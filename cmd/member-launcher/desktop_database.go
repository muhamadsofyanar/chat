// NKSC1-e157734b31e7f1b65def53f52938bcbd-47bdfe91e49c5eb13d8047741c4f675cdbf6df9d71278caf6373cc32b305b24d

package main

import (
	"context"
	"errors"
	"os"
	"path/filepath"
	"runtime"
	"time"
)

func (a *launcher) initializeDatabase(target, password string) error {
	ctx, cancel := context.WithTimeout(context.Background(), 2*time.Minute)
	defer cancel()
	installer := a.vendorBin("mariadb-install-db.exe")
	if runtime.GOOS != "darwin" {
		cmd := backgroundCommandContext(ctx, installer, "--datadir="+target, "--password="+password, "--port=13306")
		cmd.Dir = a.bundlePath("mariadb")
		return cmd.Run()
	}

	// Bootstrap in a private staging directory. The TCP account is created
	// before any listener starts. Never put the password on the command line.
	stage, err := os.MkdirTemp(a.data, ".db-init-")
	if err != nil {
		return err
	}
	defer os.RemoveAll(stage)
	schema := filepath.Join(stage, "mysql")
	setup := filepath.Join(stage, "account.sql")
	sql := "FLUSH PRIVILEGES;\nCREATE USER 'root'@'127.0.0.1' IDENTIFIED BY '" + password + "';\n" +
		"GRANT ALL PRIVILEGES ON *.* TO 'root'@'127.0.0.1' WITH GRANT OPTION;\n"
	if err := writePrivateExclusive(setup, []byte(sql)); err != nil {
		return err
	}
	// The vendor script splits an absolute basedir at spaces. Run inside it.
	cmd := backgroundCommandContext(ctx, installer, "--no-defaults", "--basedir=.",
		"--datadir="+schema, "--auth-root-authentication-method=socket", "--auth-root-socket-user=root",
		"--skip-test-db", "--skip-name-resolve", "--force", "--extra-file="+setup)
	cmd.Dir = a.bundlePath("mariadb")
	cmd.Env = []string{"PATH=/usr/bin:/bin:/usr/sbin:/sbin", "HOME=" + stage, "TMPDIR=" + stage, "LC_ALL=C"}
	if err := cmd.Run(); err != nil {
		return err
	}
	if entries, err := os.ReadDir(target); err == nil {
		if len(entries) > 0 {
			return errors.New("folder database sudah terisi")
		}
		if err := os.Remove(target); err != nil {
			return err
		}
	} else if !os.IsNotExist(err) {
		return err
	}
	return os.Rename(schema, target)
}
