// Shared by the audio rendering thread and the legacy Web Audio fallback.
export function createVoiceEncoder(rate, emit) {
  let samples = new Int16Array(800), offset = 0, phase = 0, sum = 0, count = 0;
  return {
    reset() { offset = phase = sum = count = 0; },
    write(input, gain) {
      for (const sample of input) {
        sum += sample;
        count++;
        phase += 16000;
        if (phase < rate) continue;
        const v = Math.max(-1, Math.min(1, sum / count * gain));
        sum = count = 0;
        while (phase >= rate) {
          phase -= rate;
          samples[offset++] = Math.round(v * (v < 0 ? 32768 : 32767));
          if (offset === samples.length) {
            emit(samples.buffer);
            samples = new Int16Array(800);
            offset = 0;
          }
        }
      }
    }
  };
}

if (typeof registerProcessor === 'function') {
  class VoiceCapture extends AudioWorkletProcessor {
    constructor() {
      super();
      this.enabled = false;
      this.encoder = createVoiceEncoder(sampleRate, buffer => {
        this.port.postMessage({epoch:this.epoch, buffer}, [buffer]);
      });
      this.port.onmessage = ({data}) => {
        if (this.epoch !== data.epoch) this.encoder.reset();
        this.epoch = data.epoch;
        this.enabled = data.enabled;
        this.gain = data.gain;
      };
    }
    process(inputs) {
      if (this.enabled && inputs[0]?.[0]) this.encoder.write(inputs[0][0], this.gain);
      return true;
    }
  }
  registerProcessor('rx-voice-capture', VoiceCapture);
}
