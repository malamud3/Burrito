export default function LoginStory() {
  return (
    <section className="login-story" aria-labelledby="login-story-title">
      <div className="login-story-brand">
        <span className="login-mark" aria-hidden="true">B</span>
        <span>Burrito</span>
      </div>
      <p className="login-story-kicker">בוחן מקדים</p>
      <h1 id="login-story-title">חקירת <span>פונקציה</span></h1>
      <p className="login-story-description">
        בבוחן תעבדו על פונקציה אחת במחברת דיגיטלית ובלוח שרטוט.
      </p>
      <ol className="student-steps">
        <li><strong>כותבים במחברת</strong>אפשר להוסיף דפים ולהשתמש בסרגל הנוסחאות.</li>
        <li><strong>משרטטים על מערכת הצירים</strong>אפשר לעבור בין הכתיבה לשרטוט בכל שלב.</li>
        <li><strong>בודקים ומגישים</strong>לאחר ההגשה אי אפשר לשנות את התשובה.</li>
      </ol>
    </section>
  );
}
