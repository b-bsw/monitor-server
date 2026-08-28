package store

import (
	"crypto/rand"
	"encoding/json"
	"errors"
	"log"
	"os"
	"path/filepath"
	"sync"
	"time"

	"github.com/go-webauthn/webauthn/webauthn"
)

// ErrCredentialNotFound is returned by DeleteCredential when no stored
// credential matches the given ID.
var ErrCredentialNotFound = errors.New("credential not found")

var ErrCredentialExists = errors.New("credential already exists")

const (
	MaxCredentialNameLength = 100
	MaxCredentials          = 20
)

// StoredCredential wraps a webauthn.Credential with app-level metadata.
// The credential is nested under its own "credential" key (rather than
// embedded) so webauthn.Credential's custom UnmarshalJSON — which decodes
// the entire object it's given — only ever sees its own subtree, never the
// sibling name/createdAt keys.
type StoredCredential struct {
	Credential webauthn.Credential `json:"credential"`
	Name       string              `json:"name"`
	CreatedAt  time.Time           `json:"createdAt"`
}

type passkeyData struct {
	UserHandle  []byte             `json:"userHandle"`
	Credentials []StoredCredential `json:"credentials"`
}

type PasskeyStore struct {
	path string
	mu   sync.Mutex
}

func NewPasskeyStore(path string) *PasskeyStore {
	return &PasskeyStore{path: path}
}

func (s *PasskeyStore) load() (passkeyData, error) {
	raw, err := os.ReadFile(s.path)
	if err != nil {
		return passkeyData{}, nil
	}

	var onDisk struct {
		UserHandle  []byte            `json:"userHandle"`
		Credentials []json.RawMessage `json:"credentials"`
	}
	if err := json.Unmarshal(raw, &onDisk); err != nil {
		return passkeyData{}, err
	}

	d := passkeyData{UserHandle: onDisk.UserHandle}
	migrated := 0
	for _, item := range onDisk.Credentials {
		var probe map[string]json.RawMessage
		if err := json.Unmarshal(item, &probe); err != nil {
			return passkeyData{}, err
		}

		if _, isNewFormat := probe["credential"]; isNewFormat {
			var sc StoredCredential
			if err := json.Unmarshal(item, &sc); err != nil {
				return passkeyData{}, err
			}
			d.Credentials = append(d.Credentials, sc)
			continue
		}

		// Old format: the array element is a bare webauthn.Credential.
		var cred webauthn.Credential
		if err := json.Unmarshal(item, &cred); err != nil {
			return passkeyData{}, err
		}
		d.Credentials = append(d.Credentials, StoredCredential{
			Credential: cred,
			Name:       "Passkey (unnamed)",
			CreatedAt:  time.Now().UTC(),
		})
		migrated++
	}

	if migrated > 0 {
		log.Printf("passkeys: migrated %d credential(s) to named-credential schema", migrated)
		if err := s.save(d); err != nil {
			return passkeyData{}, err
		}
	}

	return d, nil
}

func (s *PasskeyStore) save(d passkeyData) error {
	data, err := json.MarshalIndent(d, "", "  ")
	if err != nil {
		return err
	}
	if dir := filepath.Dir(s.path); dir != "." {
		if err := os.MkdirAll(dir, 0700); err != nil {
			return err
		}
	}
	dir := filepath.Dir(s.path)
	tmp, err := os.CreateTemp(dir, ".passkeys-*.tmp")
	if err != nil {
		return err
	}
	tmpName := tmp.Name()
	defer os.Remove(tmpName)
	if err := tmp.Chmod(0600); err != nil {
		tmp.Close()
		return err
	}
	if _, err := tmp.Write(data); err != nil {
		tmp.Close()
		return err
	}
	if err := tmp.Sync(); err != nil {
		tmp.Close()
		return err
	}
	if err := tmp.Close(); err != nil {
		return err
	}
	return os.Rename(tmpName, s.path)
}

// UserHandle returns the stable synthetic WebAuthn user handle, generating
// and persisting one on first use.
func (s *PasskeyStore) UserHandle() ([]byte, error) {
	s.mu.Lock()
	defer s.mu.Unlock()

	d, err := s.load()
	if err != nil {
		return nil, err
	}

	if len(d.UserHandle) > 0 {
		return d.UserHandle, nil
	}

	handle := make([]byte, 64)
	if _, err := rand.Read(handle); err != nil {
		return nil, err
	}
	d.UserHandle = handle

	if err := s.save(d); err != nil {
		return nil, err
	}
	return handle, nil
}

// StoredCredentials returns every registered credential with its metadata.
func (s *PasskeyStore) StoredCredentials() ([]StoredCredential, error) {
	s.mu.Lock()
	defer s.mu.Unlock()

	d, err := s.load()
	if err != nil {
		return nil, err
	}
	return d.Credentials, nil
}

func (s *PasskeyStore) HasAny() bool {
	creds, err := s.StoredCredentials()
	if err != nil {
		return false
	}
	return len(creds) > 0
}

// AddCredential persists a newly-registered credential under the given
// user-chosen name. The name is required — passkeys in this app are only
// ever named by the user, never auto-labelled.
func (s *PasskeyStore) AddCredential(cred webauthn.Credential, name string) error {
	if name == "" {
		return errors.New("passkey name is required")
	}
	if len([]rune(name)) > MaxCredentialNameLength {
		return errors.New("passkey name is too long")
	}

	s.mu.Lock()
	defer s.mu.Unlock()

	d, err := s.load()
	if err != nil {
		return err
	}
	if len(d.Credentials) >= MaxCredentials {
		return errors.New("maximum number of passkeys reached")
	}
	for _, stored := range d.Credentials {
		if string(stored.Credential.ID) == string(cred.ID) {
			return ErrCredentialExists
		}
	}
	d.Credentials = append(d.Credentials, StoredCredential{
		Credential: cred,
		Name:       name,
		CreatedAt:  time.Now().UTC(),
	})
	return s.save(d)
}

// UpdateCredential persists changes to an existing credential (e.g. updated
// sign count) matched by credential ID, preserving its stored name/createdAt.
func (s *PasskeyStore) UpdateCredential(cred webauthn.Credential) error {
	s.mu.Lock()
	defer s.mu.Unlock()

	d, err := s.load()
	if err != nil {
		return err
	}
	for i, sc := range d.Credentials {
		if string(sc.Credential.ID) == string(cred.ID) {
			d.Credentials[i].Credential = cred
			return s.save(d)
		}
	}
	return ErrCredentialNotFound
}

// DeleteCredential removes a single credential by ID. Returns
// ErrCredentialNotFound if no credential matches.
func (s *PasskeyStore) DeleteCredential(id []byte) error {
	s.mu.Lock()
	defer s.mu.Unlock()

	d, err := s.load()
	if err != nil {
		return err
	}

	idx := -1
	for i, sc := range d.Credentials {
		if string(sc.Credential.ID) == string(id) {
			idx = i
			break
		}
	}
	if idx == -1 {
		return ErrCredentialNotFound
	}

	d.Credentials = append(d.Credentials[:idx], d.Credentials[idx+1:]...)
	return s.save(d)
}
