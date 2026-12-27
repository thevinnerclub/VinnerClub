// Mobile number field: country code picker (India +91 by default) and the number.
// The value is kept as one string, e.g. "+91 98110 45120", so sign-in by mobile and WhatsApp links keep working.
import { useEffect, useState } from 'react';

export interface Country {
    iso: string;
    name: string;
    dial: string;
    flag: string;
    /** Digits in a mobile number (without the country code). */
    len: [number, number];
}
export const COUNTRIES: Country[] = [
    { iso: 'IN', name: 'India', dial: '91', flag: '🇮🇳', len: [10, 10] },
    { iso: 'AE', name: 'United Arab Emirates', dial: '971', flag: '🇦🇪', len: [9, 9] },
    { iso: 'US', name: 'United States', dial: '1', flag: '🇺🇸', len: [10, 10] },
    { iso: 'CA', name: 'Canada', dial: '1', flag: '🇨🇦', len: [10, 10] },
    { iso: 'GB', name: 'United Kingdom', dial: '44', flag: '🇬🇧', len: [10, 10] },
    { iso: 'AU', name: 'Australia', dial: '61', flag: '🇦🇺', len: [9, 9] },
    { iso: 'SG', name: 'Singapore', dial: '65', flag: '🇸🇬', len: [8, 8] },
    { iso: 'SA', name: 'Saudi Arabia', dial: '966', flag: '🇸🇦', len: [9, 9] },
    { iso: 'QA', name: 'Qatar', dial: '974', flag: '🇶🇦', len: [8, 8] },
    { iso: 'KW', name: 'Kuwait', dial: '965', flag: '🇰🇼', len: [8, 8] },
    { iso: 'OM', name: 'Oman', dial: '968', flag: '🇴🇲', len: [8, 8] },
    { iso: 'BH', name: 'Bahrain', dial: '973', flag: '🇧🇭', len: [8, 8] },
    { iso: 'NP', name: 'Nepal', dial: '977', flag: '🇳🇵', len: [10, 10] },
    { iso: 'LK', name: 'Sri Lanka', dial: '94', flag: '🇱🇰', len: [9, 9] },
    { iso: 'BD', name: 'Bangladesh', dial: '880', flag: '🇧🇩', len: [10, 10] },
    { iso: 'MY', name: 'Malaysia', dial: '60', flag: '🇲🇾', len: [9, 10] },
    { iso: 'DE', name: 'Germany', dial: '49', flag: '🇩🇪', len: [10, 11] },
    { iso: 'FR', name: 'France', dial: '33', flag: '🇫🇷', len: [9, 9] },
    { iso: 'NL', name: 'Netherlands', dial: '31', flag: '🇳🇱', len: [9, 9] },
    { iso: 'IE', name: 'Ireland', dial: '353', flag: '🇮🇪', len: [9, 9] },
    { iso: 'NZ', name: 'New Zealand', dial: '64', flag: '🇳🇿', len: [8, 10] },
    { iso: 'ZA', name: 'South Africa', dial: '27', flag: '🇿🇦', len: [9, 9] },
    { iso: 'JP', name: 'Japan', dial: '81', flag: '🇯🇵', len: [10, 10] },
];
const BY_ISO = new Map(COUNTRIES.map((c) => [c.iso, c]));
export const DEFAULT_COUNTRY = 'IN';

/** Split a stored number into a country and the national digits. Plain 10-digit numbers are Indian. */
export const parsePhone = (v: string, fallback = DEFAULT_COUNTRY): { iso: string; digits: string } => {
    const raw = String(v ?? '').trim();
    let d = raw.replace(/\D/g, '');
    if (!d) return { iso: fallback, digits: '' };
    if (raw.startsWith('+') || raw.startsWith('00')) {
        if (raw.startsWith('00')) d = d.slice(2);
        // longest matching code first; +1 goes to the fallback country if it is US/Canada
        const hits = COUNTRIES.filter((c) => d.startsWith(c.dial)).sort((a, b) => b.dial.length - a.dial.length);
        const best = hits.find((c) => c.iso === fallback && c.dial === hits[0]?.dial) ?? hits[0];
        if (best) return { iso: best.iso, digits: d.slice(best.dial.length) };
        return { iso: fallback, digits: d };
    }
    if (fallback === 'IN' && d.length === 11 && d.startsWith('0')) d = d.slice(1);
    if (fallback === 'IN' && d.length === 12 && d.startsWith('91')) d = d.slice(2);
    return { iso: fallback, digits: d };
};

/** "+91 98110 45120" (India), "+971 501234567" (others). */
export const formatPhone = (iso: string, digits: string) => {
    const c = BY_ISO.get(iso) ?? BY_ISO.get(DEFAULT_COUNTRY)!;
    const d = digits.replace(/\D/g, '');
    if (!d) return '';
    if (c.iso === 'IN' && d.length === 10) return `+91 ${d.slice(0, 5)} ${d.slice(5)}`;
    return `+${c.dial} ${d}`;
};

/** '' when the number is fine, else what's wrong. */
export const phoneError = (v: string) => {
    const { iso, digits } = parsePhone(v);
    const c = BY_ISO.get(iso) ?? BY_ISO.get(DEFAULT_COUNTRY)!;
    if (!digits) return 'Enter the mobile number.';
    if (c.iso === 'IN') {
        if (digits.length !== 10) return 'An Indian mobile number has 10 digits.';
        if (!/^[6-9]/.test(digits)) return 'An Indian mobile number starts with 6, 7, 8 or 9.';
        return '';
    }
    if (digits.length < c.len[0] || digits.length > c.len[1])
        return `A ${c.name} mobile number has ${c.len[0] === c.len[1] ? c.len[0] : `${c.len[0]}–${c.len[1]}`} digits.`;
    return '';
};

export const PhoneInput = ({
    value,
    onChange,
    id,
    className = '',
    inputClass = 'input',
    required,
    autoFocus,
}: {
    value: string;
    onChange: (v: string) => void;
    id?: string;
    className?: string;
    inputClass?: string;
    required?: boolean;
    autoFocus?: boolean;
}) => {
    const [iso, setIso] = useState(() => parsePhone(value).iso);
    const [digits, setDigits] = useState(() => parsePhone(value).digits);
    // Follow outside changes (e.g. the form loads another client)
    useEffect(() => {
        if (formatPhone(iso, digits) !== value && value !== `+${BY_ISO.get(iso)?.dial} ${digits}`) {
            const p = parsePhone(value, iso);
            setIso(p.iso);
            setDigits(p.digits);
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [value]);
    const c = BY_ISO.get(iso) ?? BY_ISO.get(DEFAULT_COUNTRY)!;
    const push = (i: string, d: string) => {
        setIso(i);
        setDigits(d);
        onChange(formatPhone(i, d));
    };
    const typed = (s: string) => {
        // A pasted "+91 98110 45120" or "098110 45120" picks the country by itself
        if (/^\s*(\+|00)/.test(s)) {
            const p = parsePhone(s, iso);
            return push(p.iso, p.digits.slice(0, 14));
        }
        let d = s.replace(/\D/g, '');
        if (iso === 'IN' && d.length === 11 && d.startsWith('0')) d = d.slice(1);
        push(iso, d.slice(0, Math.max(c.len[1], 10) + (iso === 'IN' ? 0 : 2)));
    };
    const shown = iso === 'IN' && digits.length > 5 ? `${digits.slice(0, 5)} ${digits.slice(5)}` : digits;
    const err = digits.length >= c.len[0] ? phoneError(formatPhone(iso, digits)) : '';
    return (
        <span className={`phonein ${className}`}>
            <style>{phoneCss}</style>
            <select className={`${inputClass} phonecc`} value={iso} onChange={(e) => push(e.target.value, digits)} aria-label="Country code">
                {COUNTRIES.map((x) => (
                    <option key={x.iso} value={x.iso}>
                        {x.flag} +{x.dial} {x.name}
                    </option>
                ))}
            </select>
            <span className="phoneccshow" aria-hidden>
                {c.flag} +{c.dial}
            </span>
            <input
                id={id}
                className={`${inputClass} phonenum${err ? ' bad' : ''}`}
                type="tel"
                inputMode="numeric"
                autoComplete="tel-national"
                placeholder={iso === 'IN' ? '98110 45120' : `${c.len[0]}${c.len[1] !== c.len[0] ? `–${c.len[1]}` : ''} digits`}
                value={shown}
                required={required}
                autoFocus={autoFocus}
                aria-invalid={!!err}
                aria-label={`Mobile number, ${c.name}`}
                onChange={(e) => typed(e.target.value)}
            />
            {err && <small className="phoneerr">{err}</small>}
        </span>
    );
};

const phoneCss = `
.phonein{display:grid;grid-template-columns:auto minmax(0,1fr);gap:6px;position:relative;align-items:center;width:100%}
.phonein .phonecc{grid-column:1;grid-row:1;width:92px;min-width:0;opacity:0;cursor:pointer;z-index:1}
.phonein .phoneccshow{grid-column:1;grid-row:1;width:92px;box-sizing:border-box;display:flex;align-items:center;justify-content:center;gap:4px;height:100%;min-height:38px;border:1px solid var(--line,#26313A);border-radius:10px;font-variant-numeric:tabular-nums;font-weight:600;pointer-events:none;white-space:nowrap}
.phonein .phoneccshow::after{content:'';width:0;height:0;border-left:4px solid transparent;border-right:4px solid transparent;border-top:5px solid currentColor;opacity:.55;margin-left:2px}
.phonein .phonecc:focus-visible+.phoneccshow{outline:2px solid var(--accent,#F97316);outline-offset:1px}
.phonein .phonenum{grid-column:2;grid-row:1;width:100%;min-width:0;letter-spacing:.02em;font-variant-numeric:tabular-nums}
.phonein .phonenum.bad{border-color:var(--bad,#F87171)}
.phonein .phoneerr{grid-column:1/-1;font-size:12px;color:var(--bad,#F87171)}
`;
