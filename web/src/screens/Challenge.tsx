import { Card, go, Header } from '../ui'
import { t } from '../i18n'

/**
 * Family Challenge Phrase (OPT-03, REQ-INT-14/15). A family agrees a question offline; when "a relative"
 * writes from a new number and asks for money, you call back on the number you saved and ask it.
 * JAGA never asks for the question or the answer and has nowhere to store them: this screen has no input.
 */
export const FAMILY_PLAYBOOK = 'family-emergency-from-a-new-number'

/** Shown under a result whose rules point to the family-emergency playbook. */
export function ChallengeCard() {
  return (
    <Card className="challenge">
      <h3>{t('Is it really them?')}</h3>
      <ol className="bullets">
        <li>{t('Do not reply to this number yet, and do not send money.')}</li>
        <li>{t('Call your family member on the number you already saved for them.')}</li>
        <li>{t('If you can\'t reach them, ask your family question: something only the real person knows.')}</li>
      </ol>
      <p className="fine">{t('A familiar voice is not proof: voices can be copied from a few seconds of audio.')}</p>
      <button className="btn" onClick={() => go('challenge')}>{t('How a family question works')}</button>
    </Card>
  )
}

export function Challenge() {
  return (
    <>
      <Header back title={t('Family question')} />
      <Card>
        <p className="lead">{t('Scammers pretend to be a son, daughter or parent "with a new number" who needs money fast. A question only your family knows stops them.')}</p>
      </Card>
      <Card>
        <h3>{t('Set it up, together, in person')}</h3>
        <ol className="bullets">
          <li>{t('Agree one question and answer face to face or on a call, not by text.')}</li>
          <li>{t('Pick something that isn\'t online: not a birthday, pet\'s name or school that appears on social media.')}</li>
          <li>{t('Tell older relatives too. They are the ones scammers call most.')}</li>
          <li>{t('Don\'t write it in a chat, a note app or JAGA. JAGA never asks for it and has nowhere to keep it.')}</li>
        </ol>
      </Card>
      <Card>
        <h3>{t('When a message or call asks for money')}</h3>
        <ol className="bullets">
          <li>{t('Stop. Urgency is the trick: "I\'m in trouble, don\'t tell anyone, send it now".')}</li>
          <li>{t('Call back on the number you saved for them, not the new one.')}</li>
          <li>{t('Ask your question. A wrong answer, an excuse or anger means hang up.')}</li>
          <li>{t('Never trust a voice or a photo alone. Both can be faked.')}</li>
        </ol>
        <button className="btn btn-primary" onClick={() => go('transfer')}>{t('Before you transfer →')}</button>
      </Card>
      <p className="fine pad">{t('Draft wording, not yet reviewed by a fraud adviser. Scam reported or money sent? Call the National Scam Response Centre on 997.')}</p>
    </>
  )
}
