// Deliver mono PCM to the page. The browser resamples to the context's 16 kHz.
class Capture extends AudioWorkletProcessor {
  process(inputs) {
    if (inputs[0]?.[0]) this.port.postMessage(inputs[0][0]);
    return true;
  }
}
registerProcessor('capture', Capture);
