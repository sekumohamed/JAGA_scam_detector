// Whisper tiny encoder (web/voice-model), inside a lazily loaded app file: the page's content policy
// forbids fetch(), so the weights travel as part of JAGA's own code and are checked against MANIFEST.json.
import url from '../../voice-model/onnx/encoder_model_quantized.onnx?inline'
export default url
