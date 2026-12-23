// NKSC1-e157734b31e7f1b65def53f52938bcbd-47bdfe91e49c5eb13d8047741c4f675cdbf6df9d71278caf6373cc32b305b24d

package services

import (
	"bytes"
	"encoding/binary"
	"errors"

	"golang.org/x/image/webp"
)

const MaxStickerBytes = 500 << 10
const stickerSide = 512

// Only VP8X (extended WebP) has an animation feature bit. Preserve it when
// forwarding an existing WhatsApp sticker as well as when sending a new one.
func animatedSticker(data []byte) bool {
	return len(data) >= 30 && string(data[12:16]) == "VP8X" && data[20]&2 != 0
}

// ValidateSticker checks the actual WebP rather than trusting the upload's name or MIME.
// Limit the compressed size and canvas before decoding any pixels.
func ValidateSticker(data []byte) error {
	invalid := errors.New("File stiker WebP tidak valid")
	if len(data) > MaxStickerBytes {
		return errors.New("Ukuran stiker maksimal 500 KB")
	}
	if len(data) < 20 || int(binary.LittleEndian.Uint32(data[4:8])) != len(data)-8 {
		return invalid
	}
	cfg, err := webp.DecodeConfig(bytes.NewReader(data))
	if err != nil {
		return invalid
	}
	if cfg.Width != stickerSide || cfg.Height != stickerSide {
		return errors.New("Ukuran stiker harus 512 × 512 piksel")
	}
	if !animatedSticker(data) {
		if len(data) > 100<<10 {
			return errors.New("Ukuran stiker statis maksimal 100 KB")
		}
		if _, err := webp.Decode(bytes.NewReader(data)); err != nil {
			return invalid
		}
		return nil
	}

	// Go's WebP decoder handles only still images. Inspect animated WebP
	// chunks without expanding the entire animation in server memory.
	u24 := func(b []byte) int { return int(b[0]) | int(b[1])<<8 | int(b[2])<<16 }
	header, frames, duration := false, 0, 0
	for pos := 12; pos < len(data); {
		if len(data)-pos < 8 {
			return invalid
		}
		tag := string(data[pos : pos+4])
		size := int(binary.LittleEndian.Uint32(data[pos+4 : pos+8]))
		pos += 8
		if size < 0 || size > len(data)-pos || size+size%2 > len(data)-pos {
			return invalid
		}
		chunk := data[pos : pos+size]
		pos += size + size%2
		switch tag {
		case "ANIM":
			if header || size != 6 {
				return invalid
			}
			header = true
		case "ANMF":
			if !header || size < 24 || 2*u24(chunk)+u24(chunk[6:])+1 > stickerSide || 2*u24(chunk[3:])+u24(chunk[9:])+1 > stickerSide {
				return invalid
			}
			// A frame must contain an image chunk, optionally preceded by alpha.
			frame := chunk[16:]
			if string(frame[:4]) == "ALPH" {
				n := int(binary.LittleEndian.Uint32(frame[4:8]))
				if n < 0 || n > len(frame)-16 {
					return invalid
				}
				frame = frame[8+n+n%2:]
			}
			if len(frame) < 13 || (string(frame[:4]) != "VP8 " && string(frame[:4]) != "VP8L") || binary.LittleEndian.Uint32(frame[4:8]) > uint32(len(frame)-8) {
				return invalid
			}
			frames++
			duration += u24(chunk[12:])
			if duration > 10000 {
				return errors.New("Durasi stiker animasi maksimal 10 detik")
			}
		}
	}
	if frames == 0 || duration == 0 {
		return invalid
	}
	return nil
}
