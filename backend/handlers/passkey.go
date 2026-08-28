package handlers

import (
	"crypto/rand"
	"encoding/base64"
	"encoding/hex"
	"errors"
	"net/http"
	"os"
	"strings"
	"sync"
	"time"

	"monitor-server/middleware"
	"monitor-server/store"

	"github.com/gin-gonic/gin"
	"github.com/go-webauthn/webauthn/webauthn"
)

// sessionTTL bounds how long an in-flight (never-finished) registration or
// login ceremony is kept in memory, backstopping abandoned ceremonies that
// never call the corresponding "finish" endpoint at all. It's set well above
// the library's own ceremony timeout so that, in the normal flow, the
// library's own expiry check always fires first.
const sessionTTL = 5 * time.Minute

var (
	waInstance   *webauthn.WebAuthn
	passkeyStore *store.PasskeyStore

	sessionMu    sync.Mutex
	sessionStore = map[string]sessionEntry{}
)

type sessionEntry struct {
	data      webauthn.SessionData
	createdAt time.Time
}

// singleUser adapts the app's one shared identity to the webauthn.User interface.
type singleUser struct {
	handle      []byte
	credentials []webauthn.Credential
}

func (u *singleUser) WebAuthnID() []byte                         { return u.handle }
func (u *singleUser) WebAuthnName() string                       { return "admin" }
func (u *singleUser) WebAuthnDisplayName() string                { return "Server Monitor" }
func (u *singleUser) WebAuthnCredentials() []webauthn.Credential { return u.credentials }

func InitPasskey() {
	rpid := os.Getenv("PASSKEY_RPID")
	if rpid == "" {
		rpid = "localhost"
	}

	originsEnv := os.Getenv("PASSKEY_ORIGIN")
	if originsEnv == "" {
		originsEnv = "http://localhost:3000"
	}
	var origins []string
	for _, o := range strings.Split(originsEnv, ",") {
		o = strings.TrimSpace(o)
		if o != "" {
			origins = append(origins, o)
		}
	}

	w, err := webauthn.New(&webauthn.Config{
		RPID:          rpid,
		RPDisplayName: "Server Monitor",
		RPOrigins:     origins,
		Timeouts: webauthn.TimeoutsConfig{
			Login:        webauthn.TimeoutConfig{Enforce: true},
			Registration: webauthn.TimeoutConfig{Enforce: true},
		},
	})
	if err != nil {
		panic("failed to init webauthn: " + err.Error())
	}
	waInstance = w
	passkeyStore = store.NewPasskeyStore("data/passkeys.json")

	go cleanupSessionsLoop()
}

func cleanupSessionsLoop() {
	ticker := time.NewTicker(time.Minute)
	defer ticker.Stop()
	for range ticker.C {
		cutoff := time.Now().Add(-sessionTTL)
		sessionMu.Lock()
		for id, entry := range sessionStore {
			if entry.createdAt.Before(cutoff) {
				delete(sessionStore, id)
			}
		}
		sessionMu.Unlock()
	}
}

func currentUser() (*singleUser, error) {
	handle, err := passkeyStore.UserHandle()
	if err != nil {
		return nil, err
	}
	stored, err := passkeyStore.StoredCredentials()
	if err != nil {
		return nil, err
	}
	creds := make([]webauthn.Credential, len(stored))
	for i, sc := range stored {
		creds[i] = sc.Credential
	}
	return &singleUser{handle: handle, credentials: creds}, nil
}

func newSessionID() (string, error) {
	b := make([]byte, 16)
	if _, err := rand.Read(b); err != nil {
		return "", err
	}
	return hex.EncodeToString(b), nil
}

func putSession(id string, data webauthn.SessionData) {
	sessionMu.Lock()
	defer sessionMu.Unlock()
	sessionStore[id] = sessionEntry{data: data, createdAt: time.Now()}
}

func takeSession(id string) (webauthn.SessionData, bool) {
	sessionMu.Lock()
	defer sessionMu.Unlock()
	entry, ok := sessionStore[id]
	if ok {
		delete(sessionStore, id)
	}
	return entry.data, ok
}

// PasskeyAvailable reports whether a passkey has already been registered.
func PasskeyAvailable(c *gin.Context) {
	c.JSON(http.StatusOK, gin.H{"available": passkeyStore.HasAny()})
}

// PasskeyList returns registered passkeys (id, name, createdAt only — never
// public keys or other raw credential material).
func PasskeyList(c *gin.Context) {
	stored, err := passkeyStore.StoredCredentials()
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "could not load passkeys"})
		return
	}

	out := make([]gin.H, 0, len(stored))
	for _, sc := range stored {
		out = append(out, gin.H{
			"id":        base64.RawURLEncoding.EncodeToString(sc.Credential.ID),
			"name":      sc.Name,
			"createdAt": sc.CreatedAt,
		})
	}
	c.JSON(http.StatusOK, gin.H{"passkeys": out})
}

// PasskeyDelete removes a single registered passkey by its base64url-encoded credential ID.
func PasskeyDelete(c *gin.Context) {
	rawID, err := base64.RawURLEncoding.DecodeString(c.Param("id"))
	if err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": "invalid passkey id"})
		return
	}

	if err := passkeyStore.DeleteCredential(rawID); err != nil {
		if errors.Is(err, store.ErrCredentialNotFound) {
			c.JSON(http.StatusNotFound, gin.H{"error": "passkey not found"})
			return
		}
		c.JSON(http.StatusInternalServerError, gin.H{"error": "could not delete passkey"})
		return
	}
	c.JSON(http.StatusOK, gin.H{"ok": true})
}

// PasskeyRegisterBegin starts a registration ceremony (must be logged in via passcode already).
func PasskeyRegisterBegin(c *gin.Context) {
	user, err := currentUser()
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "could not load user"})
		return
	}

	creation, session, err := waInstance.BeginRegistration(user)
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": err.Error()})
		return
	}

	sessionID, err := newSessionID()
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "could not create session"})
		return
	}
	putSession(sessionID, *session)

	c.JSON(http.StatusOK, gin.H{"sessionId": sessionID, "options": creation})
}

// PasskeyRegisterFinish completes a registration ceremony and persists the new credential
// under the user-chosen name passed as the "name" query param.
func PasskeyRegisterFinish(c *gin.Context) {
	name := strings.TrimSpace(c.Query("name"))
	if name == "" {
		c.JSON(http.StatusBadRequest, gin.H{"error": "passkey name is required"})
		return
	}
	if len([]rune(name)) > store.MaxCredentialNameLength {
		c.JSON(http.StatusBadRequest, gin.H{"error": "passkey name must be 100 characters or fewer"})
		return
	}

	sessionID := c.Query("sessionId")
	if sessionID == "" {
		c.JSON(http.StatusBadRequest, gin.H{"error": "sessionId required"})
		return
	}
	session, ok := takeSession(sessionID)
	if !ok {
		c.JSON(http.StatusBadRequest, gin.H{"error": "session not found or expired"})
		return
	}

	user, err := currentUser()
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "could not load user"})
		return
	}

	credential, err := waInstance.FinishRegistration(user, session, c.Request)
	if err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": err.Error()})
		return
	}

	if err := passkeyStore.AddCredential(*credential, name); err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "could not save credential"})
		return
	}

	c.JSON(http.StatusOK, gin.H{"ok": true})
}

// PasskeyLoginBegin starts a discoverable (passwordless) login ceremony.
func PasskeyLoginBegin(c *gin.Context) {
	if !passkeyStore.HasAny() {
		c.JSON(http.StatusNotFound, gin.H{"error": "no passkey registered"})
		return
	}

	assertion, session, err := waInstance.BeginDiscoverableLogin()
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": err.Error()})
		return
	}

	sessionID, err := newSessionID()
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "could not create session"})
		return
	}
	putSession(sessionID, *session)

	c.JSON(http.StatusOK, gin.H{"sessionId": sessionID, "options": assertion})
}

// PasskeyLoginFinish completes a discoverable login ceremony and issues a JWT.
func PasskeyLoginFinish(c *gin.Context) {
	sessionID := c.Query("sessionId")
	if sessionID == "" {
		c.JSON(http.StatusBadRequest, gin.H{"error": "sessionId required"})
		return
	}
	session, ok := takeSession(sessionID)
	if !ok {
		c.JSON(http.StatusBadRequest, gin.H{"error": "session not found or expired"})
		return
	}

	handler := func(rawID, userHandle []byte) (webauthn.User, error) {
		return currentUser()
	}

	credential, err := waInstance.FinishDiscoverableLogin(handler, session, c.Request)
	if err != nil {
		c.JSON(http.StatusUnauthorized, gin.H{"error": err.Error()})
		return
	}

	if err := passkeyStore.UpdateCredential(*credential); err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "could not update credential"})
		return
	}

	token, err := middleware.GenerateToken()
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "could not generate token"})
		return
	}

	c.JSON(http.StatusOK, gin.H{"token": token})
}
