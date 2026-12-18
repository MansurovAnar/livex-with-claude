import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useLanguage } from '../../i18n/LanguageContext';

// Privacy policy of the public forms (LV#109), shown in a pop-up from the forms and on its own
// page at /privacy-policy (the public link for Meta's business verification).
// The texts are long and only used here, so both languages live in this file, not in translations.js.
const CONTACT = {
  brand: 'Hədəf Kursları Balakən - LIVEX',
  tin: '3800783342',
  phone: '(+994)705242346',
  phoneHref: 'tel:+994705242346',
  email: 'hedefkurslaribalaken@gmail.com',
};

const POLICY = {
  en: {
    title: 'Privacy Policy',
    updated: 'Last updated: 18 December 2026',
    intro: 'This policy explains what personal data LIVEX collects through this website, how we use it, and the rules we follow when we use your phone number on WhatsApp.',
    sections: [
      {
        heading: '1. Who we are',
        paragraphs: [`${CONTACT.brand} is run by individual entrepreneur (fərdi sahibkar) Anar Mansurov, TIN (VÖEN) ${CONTACT.tin}. Address: 38 Z. Aliyeva Street, Balakan, Azerbaijan. We are responsible for the data described here.`],
      },
      {
        heading: '2. Data we collect',
        items: [
          'Exam registration form: the student\'s name, surname and father\'s name, class, section, foreign language, chosen exam and a parent\'s mobile number.',
          'Become Partner form: name, surname and father\'s name, address, mobile number, preferred way and time of contact, and how you heard about us.',
          'Exam records of registered students: registration, attendance, payment and results.',
          'The date and time you agreed to receive WhatsApp messages.',
          'Technical data needed to run the website: your IP address, and your language and login details stored in your browser.',
        ],
      },
      {
        heading: '3. How we use it',
        items: [
          'To process your application, register the student for the exam and run the exam.',
          'To contact you about your application, the exam and its results.',
          'To send you news about our courses and exams.',
          'To keep the website secure and prevent misuse.',
        ],
      },
      {
        heading: '4. How we use your WhatsApp number',
        items: [
          'We send WhatsApp notifications only to people who have agreed to receive them, by ticking the box in our form or by replying to our WhatsApp message that asks for permission.',
          'If we already have your number but not your consent, for example because our reception or a partner registered the student, we first send you a WhatsApp message asking for permission. If you do not agree or do not reply, we do not send you notifications.',
          'We use WhatsApp for exam information and results, replies to your application, and course news.',
          'We do not sell or rent your number or give it to others for their own advertising.',
          'We never ask for passwords, bank card details or confirmation codes on WhatsApp.',
          `You can stop the messages at any time: reply to any of our WhatsApp messages, call ${CONTACT.phone} or write to ${CONTACT.email}. After that we will not send you WhatsApp notifications. This does not cancel your exam registration.`,
        ],
      },
      {
        heading: '5. Who can see your data',
        items: [
          'Our staff who need it for their work.',
          'If a partner registered the student, that partner can see the student\'s details, exams and payments.',
          'WhatsApp (Meta), which receives your number and the message content in order to deliver our messages. Meta may process this data outside Azerbaijan under its own privacy policy.',
          'Companies that provide technical services for the website, such as hosting and fonts (Google Fonts).',
          'State authorities, when the law requires it.',
        ],
      },
      {
        heading: '6. Storage and security',
        paragraphs: ['We keep your phone number until you ask us to remove it; it is not deleted automatically. We keep other data as long as it is needed for the purposes above or required by law. Access to the system is protected by personal accounts and limited by role.'],
      },
      {
        heading: '7. Children',
        paragraphs: ['Our exams are for school students. The mobile number given for a student must belong to a parent or legal guardian, not to the student. We ask the parent or guardian for approval in a WhatsApp message, and they give it by replying to that message.'],
      },
      {
        heading: '8. Your rights',
        paragraphs: ['You can ask us what data we hold about you or your child, and ask us to correct or delete it, including your phone number. You can also withdraw your consent to WhatsApp messages at any time.'],
      },
      {
        heading: '9. Changes',
        paragraphs: ['If we change this policy, we will publish the new version on this page with a new date.'],
      },
    ],
    contactHeading: '10. Contact',
    contactText: 'For any question or request about your data, call us, write to us or visit us at 38 Z. Aliyeva Street, Balakan.',
    phoneLabel: 'Phone',
    emailLabel: 'Email',
  },
  az: {
    title: 'Məxfilik siyasəti',
    updated: 'Son yenilənmə: 18 dekabr 2026',
    intro: 'Bu siyasət LIVEX-in bu sayt vasitəsilə hansı şəxsi məlumatları topladığını, onlardan necə istifadə etdiyini və telefon nömrənizdən WhatsApp-da istifadə qaydalarını izah edir.',
    sections: [
      {
        heading: '1. Biz kimik',
        paragraphs: [`${CONTACT.brand} fərdi sahibkar Anar Mansurov tərəfindən idarə olunur, VÖEN: ${CONTACT.tin}. Ünvan: Balakən şəhəri, Z. Əliyeva küç. 38. Burada göstərilən məlumatlara görə biz məsuliyyət daşıyırıq.`],
      },
      {
        heading: '2. Topladığımız məlumatlar',
        items: [
          'İmtahana qeydiyyat formu: şagirdin adı, soyadı və ata adı, sinfi, bölməsi, xarici dili, seçilmiş imtahan və valideynin mobil nömrəsi.',
          'Partnyorluq formu: ad, soyad və ata adı, ünvan, mobil nömrə, üstünlük verdiyiniz əlaqə üsulu və vaxtı, bizim haqqımızda haradan eşitdiyiniz.',
          'Qeydiyyatdan keçmiş şagirdlərin imtahan məlumatları: qeydiyyat, iştirak, ödəniş və nəticələr.',
          'WhatsApp mesajları almağa razılıq verdiyiniz tarix və saat.',
          'Saytın işləməsi üçün lazım olan texniki məlumatlar: IP ünvanınız, həmçinin brauzerinizdə saxlanılan dil seçimi və giriş məlumatları.',
        ],
      },
      {
        heading: '3. Məlumatlardan necə istifadə edirik',
        items: [
          'Müraciətinizə baxmaq, şagirdi imtahana qeydiyyatdan keçirmək və imtahanı təşkil etmək üçün.',
          'Müraciətiniz, imtahan və onun nəticələri barədə sizinlə əlaqə saxlamaq üçün.',
          'Kurslarımız və imtahanlarımız haqqında xəbərləri göndərmək üçün.',
          'Saytın təhlükəsizliyini qorumaq və sui-istifadənin qarşısını almaq üçün.',
        ],
      },
      {
        heading: '4. WhatsApp nömrənizdən necə istifadə edirik',
        items: [
          'WhatsApp bildirişlərini yalnız formdakı qutunu işarələməklə və ya icazə istədiyimiz WhatsApp mesajına cavab verməklə razılığını bildirmiş şəxslərə göndəririk.',
          'Nömrəniz bizdə varsa, amma razılığınız yoxdursa (məsələn, şagirdi qəbul əməkdaşımız və ya partnyor qeydiyyatdan keçiribsə), əvvəlcə sizə icazə istəyən WhatsApp mesajı göndəririk. Razılıq verməsəniz və ya cavab yazmasanız, sizə bildiriş göndərmirik.',
          'WhatsApp-dan imtahan məlumatları və nəticələri, müraciətinizə cavab və kurs xəbərləri üçün istifadə edirik.',
          'Nömrənizi satmırıq, icarəyə vermirik və öz reklamları üçün başqalarına ötürmürük.',
          'WhatsApp-da heç vaxt şifrə, bank kartı məlumatları və ya təsdiq kodu istəmirik.',
          `Mesajları istənilən vaxt dayandıra bilərsiniz: WhatsApp mesajlarımızdan birinə cavab yazın, ${CONTACT.phone} nömrəsinə zəng edin və ya ${CONTACT.email} ünvanına yazın. Bundan sonra sizə WhatsApp bildirişləri göndərməyəcəyik. Bu, imtahan qeydiyyatınızı ləğv etmir.`,
        ],
      },
      {
        heading: '5. Məlumatlarınızı kim görə bilər',
        items: [
          'İşi üçün bu məlumatlara ehtiyacı olan əməkdaşlarımız.',
          'Şagirdi partnyor qeydiyyatdan keçiribsə, həmin partnyor şagirdin məlumatlarını, imtahanlarını və ödənişlərini görə bilər.',
          'Mesajlarımızı çatdırmaq üçün nömrənizi və mesajın məzmununu alan WhatsApp (Meta). Meta bu məlumatları öz məxfilik siyasətinə uyğun olaraq Azərbaycandan kənarda emal edə bilər.',
          'Sayt üçün texniki xidmət göstərən şirkətlər, məsələn, hostinq və şriftlər (Google Fonts).',
          'Qanunun tələb etdiyi hallarda dövlət orqanları.',
        ],
      },
      {
        heading: '6. Saxlanma və təhlükəsizlik',
        paragraphs: ['Telefon nömrənizi siz silinməsini istəyənə qədər saxlayırıq, o, avtomatik silinmir. Digər məlumatları yuxarıdakı məqsədlər üçün lazım olan və ya qanunun tələb etdiyi müddətdə saxlayırıq. Sistemə giriş şəxsi hesablarla qorunur və istifadəçinin roluna görə məhdudlaşdırılır.'],
      },
      {
        heading: '7. Uşaqlar',
        paragraphs: ['İmtahanlarımız məktəblilər üçündür. Şagird üçün göstərilən mobil nömrə şagirdin özünə deyil, valideyninə və ya qanuni nümayəndəsinə məxsus olmalıdır. Valideyndən və ya qanuni nümayəndədən WhatsApp mesajı ilə razılıq istəyirik, onlar da həmin mesaja cavab yazmaqla razılıq verirlər.'],
      },
      {
        heading: '8. Hüquqlarınız',
        paragraphs: ['Sizin və ya övladınız haqqında hansı məlumatları saxladığımızı soruşa, telefon nömrəniz daxil olmaqla onların düzəldilməsini və ya silinməsini istəyə bilərsiniz. WhatsApp mesajlarına verdiyiniz razılığı da istənilən vaxt geri götürə bilərsiniz.'],
      },
      {
        heading: '9. Dəyişikliklər',
        paragraphs: ['Bu siyasəti dəyişsək, yeni versiyanı yeni tarixlə bu səhifədə dərc edəcəyik.'],
      },
    ],
    contactHeading: '10. Əlaqə',
    contactText: 'Məlumatlarınızla bağlı sual və ya müraciət üçün bizə zəng edin, yazın və ya Balakən şəhəri, Z. Əliyeva küç. 38 ünvanına gəlin.',
    phoneLabel: 'Telefon',
    emailLabel: 'E-poçt',
  },
};

const LANGS = [{ value: 'az', label: 'AZ' }, { value: 'en', label: 'EN' }];

// AZ / EN toggle for the policy text only: the website language stays as the visitor set it.
export function PolicyLangToggle({ lang, onChange }) {
  const { t } = useLanguage();
  return (
    <div role="group" aria-label={t('Language')} className="policy-lang" style={{ display: 'inline-flex', flex: 'none', border: '1px solid #cbd5e1', borderRadius: 8, overflow: 'hidden' }}>
      {LANGS.map(l => (
        <button key={l.value} type="button" onClick={() => onChange(l.value)} aria-pressed={lang === l.value}
          style={{ border: 'none', padding: '0.4rem 0.9rem', fontFamily: 'inherit', fontSize: '0.95rem', fontWeight: 700, cursor: 'pointer', background: lang === l.value ? '#2563eb' : '#fff', color: lang === l.value ? '#fff' : '#475569' }}>
          {l.label}
        </button>
      ))}
    </div>
  );
}

export function PolicyText({ lang, titleId, TitleTag = 'h2' }) {
  const p = POLICY[lang];
  return (
    <div lang={lang} className="wrap-text" style={{ color: '#334155', fontSize: '1rem', lineHeight: 1.6 }}>
      <TitleTag id={titleId} style={{ margin: '0 0 0.25rem', fontSize: '1.6rem', color: '#0f172a' }}>{p.title}</TitleTag>
      <p style={{ margin: '0 0 1rem', color: '#64748b', fontSize: '0.9rem' }}>{p.updated}</p>
      <p style={{ margin: 0 }}>{p.intro}</p>
      {p.sections.map(s => (
        <section key={s.heading}>
          <h3 style={headingStyle}>{s.heading}</h3>
          {s.paragraphs?.map(text => <p key={text} style={{ margin: 0 }}>{text}</p>)}
          {s.items && (
            <ul style={{ margin: 0, paddingLeft: '1.25rem' }}>
              {s.items.map(text => <li key={text} style={{ marginBottom: '0.3rem' }}>{text}</li>)}
            </ul>
          )}
        </section>
      ))}
      <section>
        <h3 style={headingStyle}>{p.contactHeading}</h3>
        <p style={{ margin: '0 0 0.4rem' }}>{p.contactText}</p>
        <p style={{ margin: '0 0 0.4rem' }}>{p.phoneLabel}: <a href={CONTACT.phoneHref} style={contactLink}>{CONTACT.phone}</a></p>
        <p style={{ margin: 0 }}>{p.emailLabel}: <a href={`mailto:${CONTACT.email}`} style={contactLink}>{CONTACT.email}</a></p>
      </section>
    </div>
  );
}

// Rendered into <body>: the form's backdrop-filter would otherwise trap the fixed overlay inside the form.
export function PrivacyPolicyModal({ onClose }) {
  const { lang: siteLang, t } = useLanguage();
  const [lang, setLang] = useState(siteLang);
  const closeRef = useRef(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  // Focus moves into the pop-up and returns to the link; Escape closes; the page behind doesn't scroll
  useEffect(() => {
    const opener = document.activeElement;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    closeRef.current?.focus();
    const onKey = e => { if (e.key === 'Escape') onCloseRef.current(); };
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('keydown', onKey);
      document.body.style.overflow = prevOverflow;
      opener?.focus?.();
    };
  }, []);

  return createPortal(
    <div onClick={e => e.target === e.currentTarget && onClose()}
      style={{ position: 'fixed', inset: 0, zIndex: 1200, background: 'rgba(2,6,23,0.6)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontFamily: "'Montserrat', system-ui, sans-serif" }}>
      <div role="dialog" aria-modal="true" aria-labelledby="privacy-policy-title" className="modal-card"
        style={{ '--modal-w': '720px', background: '#fff', borderRadius: 16, padding: '1.5rem 2rem 2rem', width: '100%', maxWidth: 720, maxHeight: '90vh', overflowY: 'auto' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.75rem', marginBottom: '1rem' }}>
          <PolicyLangToggle lang={lang} onChange={setLang} />
          <button ref={closeRef} type="button" onClick={onClose} aria-label={t('Close')}
            style={{ width: 44, height: 44, flex: 'none', border: '1px solid #cbd5e1', borderRadius: 10, background: '#fff', color: '#334155', fontSize: '1.2rem', lineHeight: 1, cursor: 'pointer' }}>✕</button>
        </div>
        <PolicyText lang={lang} titleId="privacy-policy-title" />
      </div>
    </div>,
    document.body
  );
}

const contactLink = { color: '#2563eb', fontWeight: 600 };
const headingStyle = { margin: '1.25rem 0 0.4rem', fontSize: '1.1rem', color: '#0f172a' };
