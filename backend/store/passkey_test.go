package store

import (
	"encoding/json"
	"errors"
	"os"
	"path/filepath"
	"strings"
	"testing"

	"github.com/go-webauthn/webauthn/webauthn"
)

func newTestStore(t *testing.T) *PasskeyStore {
	t.Helper()
	path := filepath.Join(t.TempDir(), "passkeys.json")
	return NewPasskeyStore(path)
}

func TestAddCredentialRoundTrip(t *testing.T) {
	s := newTestStore(t)

	cred := webauthn.Credential{ID: []byte("cred-1"), PublicKey: []byte("pk-1")}
	if err := s.AddCredential(cred, "MacBook Touch ID"); err != nil {
		t.Fatalf("AddCredential: %v", err)
	}

	stored, err := s.StoredCredentials()
	if err != nil {
		t.Fatalf("StoredCredentials: %v", err)
	}
	if len(stored) != 1 {
		t.Fatalf("expected 1 credential, got %d", len(stored))
	}
	if stored[0].Name != "MacBook Touch ID" {
		t.Errorf("expected name %q, got %q", "MacBook Touch ID", stored[0].Name)
	}
	if stored[0].CreatedAt.IsZero() {
		t.Error("expected non-zero CreatedAt")
	}
	if string(stored[0].Credential.ID) != "cred-1" {
		t.Errorf("expected credential ID %q, got %q", "cred-1", stored[0].Credential.ID)
	}
}

func TestAddCredentialRequiresName(t *testing.T) {
	s := newTestStore(t)
	cred := webauthn.Credential{ID: []byte("cred-1")}
	if err := s.AddCredential(cred, ""); err == nil {
		t.Fatal("expected error for empty name, got nil")
	}
}

func TestDeleteCredentialNotFound(t *testing.T) {
	s := newTestStore(t)
	if err := s.AddCredential(webauthn.Credential{ID: []byte("cred-1")}, "one"); err != nil {
		t.Fatalf("AddCredential: %v", err)
	}

	err := s.DeleteCredential([]byte("does-not-exist"))
	if err != ErrCredentialNotFound {
		t.Fatalf("expected ErrCredentialNotFound, got %v", err)
	}
}

func TestUpdateCredentialNotFound(t *testing.T) {
	s := NewPasskeyStore(filepath.Join(t.TempDir(), "passkeys.json"))
	err := s.UpdateCredential(webauthn.Credential{ID: []byte("missing")})
	if !errors.Is(err, ErrCredentialNotFound) {
		t.Fatalf("UpdateCredential() error = %v, want ErrCredentialNotFound", err)
	}
}

func TestAddCredentialRejectsDuplicate(t *testing.T) {
	s := NewPasskeyStore(filepath.Join(t.TempDir(), "passkeys.json"))
	cred := webauthn.Credential{ID: []byte("duplicate"), PublicKey: []byte("pk")}
	if err := s.AddCredential(cred, "First"); err != nil {
		t.Fatal(err)
	}
	if err := s.AddCredential(cred, "Second"); !errors.Is(err, ErrCredentialExists) {
		t.Fatalf("AddCredential() error = %v, want ErrCredentialExists", err)
	}
}

func TestAddCredentialRejectsLongName(t *testing.T) {
	s := NewPasskeyStore(filepath.Join(t.TempDir(), "passkeys.json"))
	err := s.AddCredential(webauthn.Credential{ID: []byte("long-name")}, strings.Repeat("x", MaxCredentialNameLength+1))
	if err == nil {
		t.Fatal("AddCredential() succeeded with an overlong name")
	}
}

func TestDeleteCredentialRemovesOnlyMatch(t *testing.T) {
	s := newTestStore(t)
	if err := s.AddCredential(webauthn.Credential{ID: []byte("cred-1")}, "one"); err != nil {
		t.Fatalf("AddCredential: %v", err)
	}
	if err := s.AddCredential(webauthn.Credential{ID: []byte("cred-2")}, "two"); err != nil {
		t.Fatalf("AddCredential: %v", err)
	}

	if err := s.DeleteCredential([]byte("cred-1")); err != nil {
		t.Fatalf("DeleteCredential: %v", err)
	}

	stored, err := s.StoredCredentials()
	if err != nil {
		t.Fatalf("StoredCredentials: %v", err)
	}
	if len(stored) != 1 {
		t.Fatalf("expected 1 remaining credential, got %d", len(stored))
	}
	if string(stored[0].Credential.ID) != "cred-2" {
		t.Errorf("expected remaining credential %q, got %q", "cred-2", stored[0].Credential.ID)
	}
}

func TestUpdateCredentialPreservesMetadata(t *testing.T) {
	s := newTestStore(t)
	orig := webauthn.Credential{ID: []byte("cred-1"), Authenticator: webauthn.Authenticator{SignCount: 1}}
	if err := s.AddCredential(orig, "one"); err != nil {
		t.Fatalf("AddCredential: %v", err)
	}

	stored, _ := s.StoredCredentials()
	origCreatedAt := stored[0].CreatedAt

	updated := webauthn.Credential{ID: []byte("cred-1"), Authenticator: webauthn.Authenticator{SignCount: 42}}
	if err := s.UpdateCredential(updated); err != nil {
		t.Fatalf("UpdateCredential: %v", err)
	}

	stored, err := s.StoredCredentials()
	if err != nil {
		t.Fatalf("StoredCredentials: %v", err)
	}
	if len(stored) != 1 {
		t.Fatalf("expected 1 credential, got %d", len(stored))
	}
	if stored[0].Name != "one" {
		t.Errorf("expected name preserved as %q, got %q", "one", stored[0].Name)
	}
	if !stored[0].CreatedAt.Equal(origCreatedAt) {
		t.Errorf("expected CreatedAt preserved as %v, got %v", origCreatedAt, stored[0].CreatedAt)
	}
	if stored[0].Credential.Authenticator.SignCount != 42 {
		t.Errorf("expected SignCount updated to 42, got %d", stored[0].Credential.Authenticator.SignCount)
	}
}

func TestLoadMigratesOldFlatFormat(t *testing.T) {
	path := filepath.Join(t.TempDir(), "passkeys.json")

	oldFormat := map[string]any{
		"userHandle": []byte("handle-bytes"),
		"credentials": []webauthn.Credential{
			{ID: []byte("legacy-cred"), PublicKey: []byte("legacy-pk")},
		},
	}
	raw, err := json.MarshalIndent(oldFormat, "", "  ")
	if err != nil {
		t.Fatalf("marshal fixture: %v", err)
	}
	if err := os.WriteFile(path, raw, 0600); err != nil {
		t.Fatalf("write fixture: %v", err)
	}

	s := NewPasskeyStore(path)
	stored, err := s.StoredCredentials()
	if err != nil {
		t.Fatalf("StoredCredentials: %v", err)
	}
	if len(stored) != 1 {
		t.Fatalf("expected 1 migrated credential, got %d", len(stored))
	}
	if string(stored[0].Credential.ID) != "legacy-cred" {
		t.Errorf("expected credential ID %q, got %q", "legacy-cred", stored[0].Credential.ID)
	}
	if stored[0].Name != "Passkey (unnamed)" {
		t.Errorf("expected placeholder name, got %q", stored[0].Name)
	}
	if stored[0].CreatedAt.IsZero() {
		t.Error("expected migrated CreatedAt to be set to migration time, not zero")
	}

	// The migration should self-heal the on-disk file into the new format.
	rewritten, err := os.ReadFile(path)
	if err != nil {
		t.Fatalf("read rewritten file: %v", err)
	}
	var onDisk map[string]any
	if err := json.Unmarshal(rewritten, &onDisk); err != nil {
		t.Fatalf("unmarshal rewritten file: %v", err)
	}
	creds, ok := onDisk["credentials"].([]any)
	if !ok || len(creds) != 1 {
		t.Fatalf("expected 1 credential in rewritten file, got %v", onDisk["credentials"])
	}
	first, ok := creds[0].(map[string]any)
	if !ok {
		t.Fatalf("expected credential entry to be an object, got %T", creds[0])
	}
	if _, hasWrapper := first["credential"]; !hasWrapper {
		t.Error("expected rewritten entry to use the new {credential, name, createdAt} shape")
	}
}
