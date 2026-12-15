// Passes raw microphone audio to the page in 1024-sample blocks, stamped with capture time.
class MicTap extends AudioWorkletProcessor {
  constructor() {
    super();
    this.block = new Float32Array(1024);
    this.n = 0;
  }
  process([input]) {
    const channel = input[0];
    if (!channel) return true;
    if (this.n === 0) this.start = currentTime;
    this.block.set(channel, this.n);
    this.n += channel.length;
    if (this.n === this.block.length) {
      this.port.postMessage({ samples: this.block.slice(), time: this.start });
      this.n = 0;
    }
    return true;
  }
}
registerProcessor('mic-tap', MicTap);
