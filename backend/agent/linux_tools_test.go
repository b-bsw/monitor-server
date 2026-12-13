package agent

import "testing"

func TestOpenRC(t *testing.T) {
	units := parseOpenRC("Runlevel: default\n  sshd [ started ]\n  worker [ crashed ]\n  empty [ stopped ]")
	if len(units) != 3 || !units[0].Running || units[1].ActiveState != "failed" || units[2].ActiveState != "inactive" {
		t.Fatalf("%+v", units)
	}
}

func TestPackageCounts(t *testing.T) {
	for name, sample := range map[string]string{
		"apk":    "Installed Available\nlibssl-3.0 < 3.1",
		"apt":    "Listing...\nlibssl/stable 3.0 amd64 [upgradable from: 2]",
		"dnf":    "kernel.x86_64 6.0 updates",
		"yum":    "vim.x86_64 8.0 updates",
		"pacman": "vim 8 -> 9",
		"zypper": "S | Repository | Name\nv | Main | vim | 8 | 9 | x86_64",
	} {
		if countUpdates(name, sample) != 1 || countUpdates(name, "") != 0 {
			t.Errorf("wrong count for %s", name)
		}
	}
}
func TestNoPackageTools(t *testing.T) {
	t.Setenv("PATH", t.TempDir())
	r := Report{Extra: map[string]any{}, Errors: map[string]string{}}
	updates(&r)
	if r.Errors["updates"] != "unsupported" || r.Extra["pending updates"] != nil {
		t.Fatal(r)
	}
}
