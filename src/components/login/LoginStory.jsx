import React from 'react';

export default function LoginStory() {
  return (
    <section className="login-story" aria-labelledby="login-story-title">
      <div className="login-story-brand">
        <span className="login-mark" aria-hidden="true">B</span>
        <span>Burrito</span>
      </div>
      <p className="login-story-kicker">בחינה עצמאית</p>
      <h1 id="login-story-title">
        פותרים פונקציה.
        <br />
        <span>משרטטים את הדרך.</span>
      </h1>
      <p className="login-story-description">
        בחינה עצמאית בחקירת פונקציה, עם מקום לדרך שלכם ולוח שרטוט דיגיטלי.
      </p>
      <div className="login-feature-grid" aria-label="מה מחכה לך במרחב">
        <div className="login-feature">
          <span>01</span>
          <strong>מתחילים מהפונקציה</strong>
          <small>עונים על סעיפי החקירה</small>
        </div>
        <div className="login-feature">
          <span>02</span>
          <strong>מראים את הדרך</strong>
          <small>כותבים תשובות עצמאיות</small>
        </div>
        <div className="login-feature">
          <span>03</span>
          <strong>משרטטים סקיצה</strong>
          <small>נעזרים בלוח השרטוט</small>
        </div>
      </div>
      <p className="login-session-note">
        <span aria-hidden="true" />
        הבוחן מסתיים לאחר ההגשה
      </p>
    </section>
  );
}
