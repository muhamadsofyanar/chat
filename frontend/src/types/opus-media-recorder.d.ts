declare module 'opus-media-recorder' {
  const OpusMediaRecorder: new (
    stream: MediaStream,
    options: { mimeType: string },
    workerOptions: { encoderWorkerFactory: () => Worker; OggOpusEncoderWasmPath: string },
  ) => MediaRecorder;
  export default OpusMediaRecorder;
}
