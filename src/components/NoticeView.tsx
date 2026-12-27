import { useState } from 'react';
import { ChevronLeft } from 'lucide-react';

const ENGLISH_BULLETS = [
  'Agents should be aware of the source and safety of Points or Coins involved in every transaction. Please carefully verify every transaction, especially large amounts with unusually low prices, and report suspicious transactions or disputes to the official team immediately.',
  'If a transaction is related to fraud, scam, malicious refund, or any illegal activity, the platform may freeze or deduct the related Points or Coins.',
  'Please follow platform pricing rules and maintain market order. Do not buy or sell Coins at unusually low or high prices.',
  'Agents should not provide Coins to users on credit. If an agent chooses to sell Coins on credit, all related risks, disputes, losses, and collection responsibilities shall be borne solely by the agent.',
  'The company reserves the right of final interpretation on all related cases.',
];

const URDU_BULLETS = [
  'ایجنٹس کو Points اور Coins اور ان کے تحفظ کے بارے میں مکمل معلومات ہونی چاہئیں۔ ہر ٹرانزیکشن کو اچھی طرح چیک کریں، خاص طور پر اگر رقم زیادہ ہو اور قیمت بہت کم ہو۔ اگر کوئی مشکوک ٹرانزیکشن یا مسئلہ نظر آئے تو فوراً آفیشل ٹیم کو اطلاع دیں۔',
  'اگر کوئی ٹرانزیکشن فراڈ، دھوکہ دہی، غلط ریفنڈ یا کسی غیر قانونی کام سے متعلق ہو، تو پلیٹ فارم متعلقہ Coins یا Points کو فریز یا واپس لے سکتا ہے۔',
  'پلیٹ فارم کے قیمتوں کے اصولوں پر عمل کریں اور مارکیٹ کا نظام برقرار رکھیں۔ Coins کو بہت کم یا بہت زیادہ قیمت پر نہ خریدیں اور نہ ہی فروخت کریں۔',
  'ایجنٹس صارفین کو ادھار پر Coins نہ دیں۔ اگر کوئی ایجنٹ اپنی مرضی سے ادھار دیتا ہے تو اس سے ہونے والے تمام نقصانات، تنازعات اور رقم کی وصولی کی ذمہ داری اسی ایجنٹ کی ہوگی۔',
  'تمام متعلقہ معاملات میں حتمی فیصلہ کرنے کا حق کمپنی کے پاس محفوظ ہے۔',
];

export function NoticeView({ onBack }: { onBack: () => void }) {
  const [lang, setLang] = useState<'en' | 'ur'>('en');

  return (
    <div
      dir="ltr"
      className="min-h-[calc(100vh-4rem)] -mx-3 sm:-mx-5 -mt-3 sm:-mt-4 px-4 pb-10 bg-gradient-to-b from-[#1a0526] via-[#2b063c] to-[#12031c] text-white flex flex-col"
    >
      {/* Top Bar */}
      <div className="sticky top-0 z-20 -mx-4 px-4 py-3 bg-[#1a0526]/90 backdrop-blur-md border-b border-fuchsia-500/20 flex items-center justify-between gap-3">
        <button
          type="button"
          onClick={onBack}
          aria-label="Back"
          className="w-10 h-10 rounded-full bg-white/10 hover:bg-white/20 flex items-center justify-center text-white shrink-0 cursor-pointer"
        >
          <ChevronLeft className="w-5 h-5" />
        </button>
        <h1 className="font-display text-xs sm:text-sm font-bold tracking-wide text-center truncate">
          IMPORTANT NOTICE FOR ALL AGENTS
        </h1>
        <div className="flex items-center p-0.5 rounded-lg bg-white/10 border border-white/15 shrink-0">
          <button
            type="button"
            onClick={() => setLang('en')}
            className={`px-2.5 py-1 rounded-md text-[11px] font-bold transition-colors cursor-pointer whitespace-nowrap ${
              lang === 'en' ? 'bg-fuchsia-600 text-white' : 'text-white/75 hover:text-white'
            }`}
          >
            EN
          </button>
          <button
            type="button"
            onClick={() => setLang('ur')}
            className={`px-2.5 py-1 rounded-md text-[11px] font-bold transition-colors cursor-pointer whitespace-nowrap ${
              lang === 'ur' ? 'bg-fuchsia-600 text-white' : 'text-white/75 hover:text-white'
            }`}
          >
            اردو
          </button>
        </div>
      </div>

      {/* Glowing Purple-Magenta Official Notice Card */}
      <div className="relative mt-6 max-w-md w-full mx-auto rounded-[28px] p-[1.5px] bg-gradient-to-b from-fuchsia-400 via-purple-500/60 to-pink-500 shadow-[0_0_45px_rgba(192,38,211,0.35)]">
        <div className="rounded-[27px] bg-gradient-to-b from-[#230633] via-[#1c0529] to-[#290638] px-5 py-7 sm:px-6 space-y-5 relative overflow-hidden">
          <div className="pointer-events-none absolute -top-20 -right-16 w-48 h-48 rounded-full bg-fuchsia-500/20 blur-3xl" />
          <div className="pointer-events-none absolute -bottom-16 -left-16 w-48 h-48 rounded-full bg-purple-600/20 blur-3xl" />

          {lang === 'en' ? (
            <div className="relative z-10 space-y-4">
              <h2 className="font-display text-xl sm:text-2xl font-extrabold text-center leading-tight tracking-wide text-white drop-shadow-[0_0_16px_rgba(236,72,153,0.85)]">
                IMPORTANT NOTICE TO ALL
                <br />
                AGENTS
              </h2>

              <p className="text-[13px] font-semibold leading-relaxed text-white/95">
                As HUMSAFAR continues to grow, maintaining a safe, fair, and sustainable trading
                environment is a shared responsibility between the platform and all agents. To
                protect the interests of all parties and reduce potential risks,
              </p>

              <p className="text-[13px] font-bold text-amber-300">
                Please carefully review and follow the guidelines below:
              </p>

              <ul className="space-y-3">
                {ENGLISH_BULLETS.map((text, idx) => (
                  <li key={idx} className="flex items-start gap-2.5 text-[12.5px] leading-relaxed text-white/95 font-medium">
                    <span className="mt-1.5 w-2 h-2 rounded-full bg-pink-500 shrink-0 shadow-[0_0_8px_rgba(236,72,153,0.9)]" />
                    <span>{text}</span>
                  </li>
                ))}
              </ul>

              <p className="text-[12.5px] font-semibold leading-relaxed text-white/90 pt-1">
                To all our valued partners, HUMSAFAR&apos;s growth would not be possible without the
                support and contribution of every agent. As our platform continues to expand, new
                opportunities and challenges will always arise. By working together, following the
                rules, and maintaining a healthy marketplace, we can create a safer and more
                successful future for everyone.
              </p>

              <p className="text-center text-[13px] font-bold text-amber-300 leading-relaxed pt-1">
                Thank you for your trust, cooperation, and continued partnership with HUMSAFAR. We
                look forward to growing and succeeding together.
              </p>

              <div className="flex justify-end pt-2">
                <div className="rounded-2xl border border-amber-300/60 bg-black/35 px-4 py-2 text-center shadow-[0_0_16px_rgba(251,191,36,0.25)]">
                  <p className="text-xs font-extrabold text-amber-300 leading-tight">HUMSAFAR Team</p>
                  <p className="text-[11px] font-bold text-amber-200 leading-tight mt-0.5">Dec 2026</p>
                </div>
              </div>
            </div>
          ) : (
            <div dir="rtl" className="relative z-10 space-y-4 text-right font-[var(--font-urdu)]">
              <p className="text-sm font-semibold leading-loose text-white/95">
                جیسے جیسے HUMSAFAR آگے بڑھ رہا ہے، ایک محفوظ اور منصفانہ مارکیٹ بنانا پلیٹ فارم اور
                تمام ایجنٹس کی مشترکہ ذمہ داری ہے۔ سب کے فائدے اور تحفظ کے لیے براہِ کرم درج ذیل
                باتوں پر عمل کریں:
              </p>

              <ul className="space-y-3.5">
                {URDU_BULLETS.map((text, idx) => (
                  <li key={idx} className="flex items-start gap-2.5 text-[13.5px] leading-loose text-white/95">
                    <span className="mt-2.5 w-2 h-2 rounded-full bg-pink-500 shrink-0 shadow-[0_0_8px_rgba(236,72,153,0.9)]" />
                    <span>{text}</span>
                  </li>
                ))}
              </ul>

              <p className="text-[13px] leading-loose text-white/90 pt-1">
                ہمارے تمام پارٹنرز کا شکریہ۔ HUMSAFAR کی ترقی میں آپ سب کا اہم کردار ہے۔ جیسے جیسے
                پلیٹ فارم بڑھے گا، نئے مواقع اور چیلنجز بھی آئیں گے۔ اگر ہم سب مل کر قواعد پر عمل
                کریں اور ایک اچھی مارکیٹ برقرار رکھیں تو ہم سب کے لیے زیادہ محفوظ اور کامیاب مستقبل
                بنا سکتے ہیں۔
              </p>

              <p className="text-[13.5px] font-semibold text-amber-300 leading-loose">
                آپ کے اعتماد، تعاون اور مسلسل شراکت داری کا شکریہ۔ ہمیں امید ہے کہ ہم آئندہ بھی مل
                کر ترقی اور کامیابی حاصل کریں گے۔
              </p>

              <div className="flex justify-start pt-2">
                <div className="rounded-2xl border border-amber-300/60 bg-black/35 px-4 py-2 text-center shadow-[0_0_16px_rgba(251,191,36,0.25)]">
                  <p className="text-xs font-extrabold text-amber-300 leading-relaxed">
                    ہم سفر ٹیم
                  </p>
                  <p className="text-[11px] font-bold text-amber-200 leading-tight">دسمبر 2026</p>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
