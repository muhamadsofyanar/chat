// NKSC1-76d3fb833a54d336e16b0f7ac97dca40-ebab5613b4c0a685124646af8b2cdeeea7a989edcb5e51a09477d2bb2c742fd3

package embeddingruntime

import (
	"archive/tar"
	"archive/zip"
	"compress/gzip"
	"context"
	"crypto/sha256"
	"encoding/hex"
	"fmt"
	"io"
	"net/http"
	"os"
	"os/exec"
	"path/filepath"
	"runtime"
	"strings"

	"wa-assistant/backend/processutil"
)

const nodeVersion = "v24.21.0"

var nodeDownloads = map[string]struct{ platform, extension, sha string }{
	"darwin/arm64":  {"darwin-arm64", "tar.gz", "bed7eea5325e1108f32ce5228ddd6a5f0f08a499ee42aa7442aea583702f6057"},
	"darwin/amd64":  {"darwin-x64", "tar.gz", "1462cb3b3046b815cf8ea436d3da450ec1a9f11dac7e5a46b0ada5305d7e8097"},
	"linux/arm64":   {"linux-arm64", "tar.gz", "724282c3b43aec998aa9527380465b45d229e021b58035f5f4f63095eabfe5d5"},
	"linux/amd64":   {"linux-x64", "tar.gz", "6e1db87ef58b8819e5d5402eff1536491b18edd8eb7bee5ef7897876e88dc5ff"},
	"windows/amd64": {"win-x64", "zip", "158f7685b44de51f6c0df1d153526cbcd3e1bc739a8dfc607721cef75de9e541"},
}

func provisionNode(ctx context.Context, root string) (string, string, error) {
	if node, err := exec.LookPath("node"); err == nil {
		output, err := processutil.CommandContext(ctx, node, "--version").Output()
		var major, minor int
		_, _ = fmt.Sscanf(strings.TrimSpace(string(output)), "v%d.%d", &major, &minor)
		if err == nil && (major > 22 || major == 22 && minor >= 12) {
			candidates := []string{filepath.Join(filepath.Dir(node), "node_modules", "npm", "bin", "npm-cli.js")}
			if npm, err := exec.LookPath("npm"); err == nil {
				if resolved, err := filepath.EvalSymlinks(npm); err == nil && strings.HasSuffix(resolved, ".js") {
					candidates = append(candidates, resolved)
				}
			}
			for _, npm := range candidates {
				if _, err := os.Stat(npm); err == nil {
					return node, npm, nil
				}
			}
		}
	}
	download, ok := nodeDownloads[runtime.GOOS+"/"+runtime.GOARCH]
	if !ok {
		return "", "", fmt.Errorf("unsupported platform")
	}
	name := "node-" + nodeVersion + "-" + download.platform
	destination := filepath.Join(root, name)
	nodeRelative, npmRelative := "bin/node", "lib/node_modules/npm/bin/npm-cli.js"
	if runtime.GOOS == "windows" {
		nodeRelative, npmRelative = "node.exe", "node_modules/npm/bin/npm-cli.js"
	}
	node, npm := filepath.Join(destination, nodeRelative), filepath.Join(destination, npmRelative)
	if _, err := os.Stat(filepath.Join(destination, ".ready")); err == nil {
		return node, npm, nil
	}
	stage, err := os.MkdirTemp(root, ".node-")
	if err != nil {
		return "", "", err
	}
	defer os.RemoveAll(stage)
	archive := filepath.Join(stage, "download")
	request, err := http.NewRequestWithContext(ctx, http.MethodGet, "https://nodejs.org/dist/"+nodeVersion+"/"+name+"."+download.extension, nil)
	if err != nil {
		return "", "", err
	}
	response, err := http.DefaultClient.Do(request)
	if err != nil {
		return "", "", err
	}
	defer response.Body.Close()
	if response.StatusCode != 200 {
		return "", "", fmt.Errorf("node download status %d", response.StatusCode)
	}
	file, err := os.OpenFile(archive, os.O_CREATE|os.O_EXCL|os.O_WRONLY, 0600)
	if err != nil {
		return "", "", err
	}
	digest := sha256.New()
	n, copyErr := io.Copy(io.MultiWriter(file, digest), io.LimitReader(response.Body, (128<<20)+1))
	closeErr := file.Close()
	if copyErr != nil {
		return "", "", copyErr
	}
	if closeErr != nil {
		return "", "", closeErr
	}
	if n > 128<<20 || hex.EncodeToString(digest.Sum(nil)) != download.sha {
		return "", "", fmt.Errorf("node checksum mismatch")
	}
	extracted := filepath.Join(stage, "extracted")
	if err = extractNode(archive, extracted, name, download.extension); err != nil {
		return "", "", err
	}
	for _, relative := range []string{nodeRelative, npmRelative} {
		if _, err = os.Stat(filepath.Join(extracted, relative)); err != nil {
			return "", "", err
		}
	}
	if err = os.WriteFile(filepath.Join(extracted, ".ready"), []byte("1"), 0600); err != nil {
		return "", "", err
	}
	if err = os.Rename(extracted, destination); err != nil {
		if _, readyErr := os.Stat(filepath.Join(destination, ".ready")); readyErr != nil {
			return "", "", err
		}
	}
	return node, npm, nil
}

func extractNode(archive, destination, prefix, extension string) error {
	var total int64
	write := func(name string, size int64, mode os.FileMode, reader io.Reader) error {
		name = strings.TrimPrefix(strings.ReplaceAll(name, "\\", "/"), prefix+"/")
		if name == "" || name == prefix || strings.HasSuffix(name, "/") {
			return nil
		}
		if !filepath.IsLocal(name) || strings.Contains(name, ":") {
			return fmt.Errorf("invalid node archive path")
		}
		total += size
		if size < 0 || total > 512<<20 {
			return fmt.Errorf("node archive too large")
		}
		target := filepath.Join(destination, filepath.FromSlash(name))
		if err := os.MkdirAll(filepath.Dir(target), 0700); err != nil {
			return err
		}
		out, err := os.OpenFile(target, os.O_CREATE|os.O_EXCL|os.O_WRONLY, mode.Perm()|0600)
		if err != nil {
			return err
		}
		_, err = io.CopyN(out, reader, size)
		closeErr := out.Close()
		if err != nil {
			return err
		}
		return closeErr
	}
	if extension == "zip" {
		archive, err := zip.OpenReader(archive)
		if err != nil {
			return err
		}
		defer archive.Close()
		for _, entry := range archive.File {
			if !entry.Mode().IsRegular() {
				continue
			}
			reader, err := entry.Open()
			if err != nil {
				return err
			}
			err = write(entry.Name, int64(entry.UncompressedSize64), entry.Mode(), reader)
			reader.Close()
			if err != nil {
				return err
			}
		}
		return nil
	}
	file, err := os.Open(archive)
	if err != nil {
		return err
	}
	defer file.Close()
	gz, err := gzip.NewReader(file)
	if err != nil {
		return err
	}
	defer gz.Close()
	reader := tar.NewReader(gz)
	for {
		entry, err := reader.Next()
		if err == io.EOF {
			return nil
		}
		if err != nil {
			return err
		}
		if entry.Typeflag != tar.TypeReg {
			continue
		} // npm is invoked via its JS file, not archive symlinks.
		if err = write(entry.Name, entry.Size, os.FileMode(entry.Mode), reader); err != nil {
			return err
		}
	}
}
