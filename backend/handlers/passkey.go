package handlers

import (
	"crypto/rand"
	"encoding/hex"
	"net/http"
	"os"
	"strings"
	"sync"

	"monitor-server/middleware"
	"monitor-server/store"

	"github.com/gin-gonic/gin"
	"github.com/go-webauthn/webauthn/webauthn"
)

var (
	waInstance   *webauthn.WebAuthn
	passkeyStore *store.PasskeyStore

	sessionMu    sync.Mutex
	sessionStore = map[string]webauthn.SessionData{}
)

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
	})
	if err != nil {
		panic("failed to init webauthn: " + err.Error())
	}
	waInstance = w
	passkeyStore = store.NewPasskeyStore("data/passkeys.json")
}

func currentUser() (*singleUser, error) {
	handle, err := passkeyStore.UserHandle()
	if err != nil {
		return nil, err
	}
	creds, err := passkeyStore.Credentials()
	if err != nil {
		return nil, err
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
	sessionStore[id] = data
}

func takeSession(id string) (webauthn.SessionData, bool) {
	sessionMu.Lock()
	defer sessionMu.Unlock()
	data, ok := sessionStore[id]
	if ok {
		delete(sessionStore, id)
	}
	return data, ok
}

// PasskeyAvailable reports whether a passkey has already been registered.
func PasskeyAvailable(c *gin.Context) {
	c.JSON(http.StatusOK, gin.H{"available": passkeyStore.HasAny()})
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

// PasskeyRegisterFinish completes a registration ceremony and persists the new credential.
func PasskeyRegisterFinish(c *gin.Context) {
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

	if err := passkeyStore.AddCredential(*credential); err != nil {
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
