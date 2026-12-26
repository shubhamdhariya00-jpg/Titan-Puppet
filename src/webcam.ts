import type { HandLandmarker } from '@mediapipe/tasks-vision';
import { HandTracker, measureHand } from './hands';

const MODEL = 'https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task';

export async function createHandLandmarker() {
  const { FilesetResolver, HandLandmarker } = await import('@mediapipe/tasks-vision');
  const base = new URL(import.meta.env.BASE_URL, document.baseURI);
  const directory = new URL('vision/', base).href.slice(0, -1);
  const runtime = await FilesetResolver.forVisionTasks(directory);
  return HandLandmarker.createFromOptions(runtime, {
    baseOptions: { modelAssetPath: import.meta.env.VITE_HAND_MODEL_URL || MODEL, delegate: 'CPU' },
    runningMode: 'VIDEO', numHands: 2,
    minHandDetectionConfidence: 0.55, minHandPresenceConfidence: 0.55, minTrackingConfidence: 0.55,
  });
}

function waitForVideo(video: HTMLVideoElement) {
  let timer = 0;
  const timeout = new Promise<never>((_, reject) => {
    timer = window.setTimeout(() => reject(new Error('The camera did not provide a playable video stream.')), 12000);
  });
  return Promise.race([video.play(), timeout]).finally(() => window.clearTimeout(timer));
}

export class Webcam {
  tracker = new HandTracker();
  running = false;
  private stream?: MediaStream;
  private detector?: HandLandmarker;
  private epoch = 0;
  private videoTime = -1;
  private sampleTime = -Infinity;

  constructor(readonly video: HTMLVideoElement, private readonly fail: (error: unknown) => void) {}

  async start() {
    this.stop();
    const epoch = this.epoch;
    try {
      if (!navigator.mediaDevices?.getUserMedia) throw new Error('Camera requires Chrome on localhost or HTTPS.');
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { width: { ideal: 640 }, height: { ideal: 480 }, facingMode: 'user' }, audio: false,
      });
      if (this.epoch !== epoch) {
        stream.getTracks().forEach(track => track.stop());
        return;
      }
      this.stream = stream;
      stream.getVideoTracks().forEach(track => track.addEventListener('ended', () => {
        if (this.epoch === epoch) this.fail(new Error('The camera disconnected.'));
      }));
      this.video.srcObject = stream;
      await waitForVideo(this.video);
      if (this.epoch !== epoch) return;
      const detector = await createHandLandmarker();
      if (this.epoch !== epoch) {
        detector.close();
        return;
      }
      this.detector = detector;
      this.running = true;
    } catch (error) {
      if (this.epoch === epoch) this.fail(error);
    }
  }

  sample(now: number) {
    if (!this.detector || this.video.readyState < 2 || this.video.currentTime === this.videoTime ||
      now - this.sampleTime < 40) return;
    this.videoTime = this.video.currentTime;
    this.sampleTime = now;
    try {
      const frame = this.detector.detectForVideo(this.video, now);
      this.tracker.update(frame.landmarks.map((landmarks, i) => {
        const hand = frame.handedness[i]?.[0];
        return measureHand(landmarks, hand?.categoryName ?? '', hand?.score ?? 0,
          this.video.videoWidth / this.video.videoHeight);
      }), now);
    } catch (error) {
      this.fail(error);
    }
  }

  stop() {
    this.epoch++;
    this.running = false;
    this.stream?.getTracks().forEach(track => track.stop());
    this.stream = undefined;
    this.video.srcObject = null;
    this.detector?.close();
    this.detector = undefined;
    this.tracker = new HandTracker();
    this.videoTime = -1;
    this.sampleTime = -Infinity;
  }
}
