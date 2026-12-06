import React from 'react';
import StudyHint from '../math/StudyHint';
import FunctionNotebook from './FunctionNotebook';

export default function FunctionStudyStepCard({
  id,
  title,
  hints,
  onHintReveal,
  notebook,
}) {
  return (
    <article className={`renato-card renato-card-${id}`}>
      <header className="renato-card-heading">
        <div>
          <span className="renato-hint-label">שלב בחקירה</span>
          <h3>{title}</h3>
        </div>
      </header>
      {hints && <StudyHint hints={hints} onReveal={onHintReveal} />}
      <FunctionNotebook {...notebook} />
    </article>
  );
}
