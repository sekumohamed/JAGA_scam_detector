// Whisper tiny configuration and tokenizer (web/voice-model).
import config from '../../voice-model/config.json'
import generation from '../../voice-model/generation_config.json'
import preprocessor from '../../voice-model/preprocessor_config.json'
import tokenizer from '../../voice-model/tokenizer.json?raw'
import tokenizerConfig from '../../voice-model/tokenizer_config.json'
import manifest from '../../voice-model/MANIFEST.json'
export { manifest }
export const FILES: Record<string, string> = {
  'config.json': JSON.stringify(config),
  'generation_config.json': JSON.stringify(generation),
  'preprocessor_config.json': JSON.stringify(preprocessor),
  'tokenizer.json': tokenizer,
  'tokenizer_config.json': JSON.stringify(tokenizerConfig),
}
