package store

import (
	"crypto/rand"
	"encoding/json"
	"os"
	"path/filepath"
	"sync"

	"github.com/go-webauthn/webauthn/webauthn"
)

type passkeyData struct {
	UserHandle  []byte                `json:"userHandle"`
	Credentials []webauthn.Credential `json:"credentials"`
}

type PasskeyStore struct {
	path string
	mu   sync.Mutex
}

func NewPasskeyStore(path string) *PasskeyStore {
	return &PasskeyStore{path: path}
}

func (s *PasskeyStore) load() (passkeyData, error) {
	data, err := os.ReadFile(s.path)
	if err != nil {
		return passkeyData{}, nil
	}
	var d passkeyData
	if err := json.Unmarshal(data, &d); err != nil {
		return passkeyData{}, err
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
	return os.WriteFile(s.path, data, 0600)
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

func (s *PasskeyStore) Credentials() ([]webauthn.Credential, error) {
	s.mu.Lock()
	defer s.mu.Unlock()

	d, err := s.load()
	if err != nil {
		return nil, err
	}
	return d.Credentials, nil
}

func (s *PasskeyStore) HasAny() bool {
	creds, err := s.Credentials()
	if err != nil {
		return false
	}
	return len(creds) > 0
}

func (s *PasskeyStore) AddCredential(cred webauthn.Credential) error {
	s.mu.Lock()
	defer s.mu.Unlock()

	d, err := s.load()
	if err != nil {
		return err
	}
	d.Credentials = append(d.Credentials, cred)
	return s.save(d)
}

// UpdateCredential persists changes to an existing credential (e.g. updated
// sign count) matched by credential ID.
func (s *PasskeyStore) UpdateCredential(cred webauthn.Credential) error {
	s.mu.Lock()
	defer s.mu.Unlock()

	d, err := s.load()
	if err != nil {
		return err
	}
	for i, c := range d.Credentials {
		if string(c.ID) == string(cred.ID) {
			d.Credentials[i] = cred
			break
		}
	}
	return s.save(d)
}
