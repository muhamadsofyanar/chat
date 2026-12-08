# Status video fixture

`video.mp4` is a locally generated one-second 160 × 120 green frame with silent AAC audio and H.264 video. It contains no customer content.

Regenerate with FFmpeg (only required to regenerate the fixture, not at runtime):

```sh
ffmpeg -v error -f lavfi -i 'color=c=0x128c7e:s=160x120:r=10' -f lavfi -i 'anullsrc=r=44100:cl=mono' -t 1 -c:v libx264 -pix_fmt yuv420p -c:a aac -movflags +faststart -y video.mp4
```

<!-- NKSC1-76d3fb833a54d336e16b0f7ac97dca40-ebab5613b4c0a685124646af8b2cdeeea7a989edcb5e51a09477d2bb2c742fd3 -->
