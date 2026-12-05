/**
 * Sign in, live mode only (the root layout sends anyone signed out here; demo mode never shows
 * it). Your email, then the six-digit code sent to it (Resend after a short wait), then, for a
 * new account, your name and UPI ID (optional, checked as name@bank like Profile). Errors are
 * the server's own words. Plain white page, slate ink, a lime button, flat fields.
 *
 * On the web build the website serves at /app, someone signed in on the website never sees this
 * (`session.ts` signs them in with its cookie), and "Use your password instead" goes to the
 * website's own log-in, which comes back here.
 */
import { useEffect, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { DottedBackground } from '@/components/DottedBackground';
import { Logo } from '@/components/Logo';
import { BigButton } from '@/components/receipt/parts';
import { StatusShade } from '@/components/Screen';
import { Txt } from '@/components/Txt';
import { messageOf } from '@/data/api';
import { SAME_ORIGIN } from '@/data/mode';
import { finishProfile, sendCode, signOut, useSession, verifyCode } from '@/data/session';
import { UPI_ID } from '@/lib/pay';
import { colors, fonts, gutter, radius, stroke, type as typeScale } from '@/theme/tokens';

type Step = 'email' | 'code' | 'profile';

/** How long before a new code can be asked for. */
const RESEND_AFTER_S = 30;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export default function SignInScreen() {
  const session = useSession();
  const insets = useSafeAreaInsets();
  const [step, setStep] = useState<Step>(session.needsProfile ? 'profile' : 'email');
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [name, setName] = useState(session.needsProfile ? (session.user?.name ?? '') : '');
  const [upi, setUpi] = useState('');
  const [err, setErr] = useState('');
  const [upiErr, setUpiErr] = useState(false);
  const [busy, setBusy] = useState(false);
  const [sentAt, setSentAt] = useState(0);
  const [now, setNow] = useState(() => Date.now());

  // The Resend countdown.
  useEffect(() => {
    if (step !== 'code') return;
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [step]);
  const wait = Math.max(0, RESEND_AFTER_S - Math.floor((now - sentAt) / 1000));

  async function run(f: () => Promise<void>) {
    if (busy) return;
    setBusy(true);
    setErr('');
    try {
      await f();
    } catch (e) {
      setErr(messageOf(e));
    } finally {
      setBusy(false);
    }
  }

  function askCode() {
    const clean = email.trim();
    if (!EMAIL.test(clean)) {
      setErr('That doesn’t look like an email address.');
      return;
    }
    run(async () => {
      await sendCode(clean);
      setCode('');
      setSentAt(Date.now());
      setNow(Date.now());
      setStep('code');
    });
  }

  function check(typed = code) {
    if (typed.length !== 6) {
      setErr('The code is six digits.');
      return;
    }
    run(async () => {
      const { isNewUser, user } = await verifyCode(email, typed);
      // A new account names itself next; anyone else is in, and the layout opens the app.
      if (isNewUser) {
        setName(user.name);
        setStep('profile');
      }
    });
  }

  function typeCode(t: string) {
    const digits = t.replace(/\D/g, '').slice(0, 6);
    setCode(digits);
    if (err) setErr('');
    if (digits.length === 6) check(digits);
  }

  function saveProfile() {
    const cleanName = name.trim();
    const cleanUpi = upi.trim();
    if (!cleanName) {
      setErr('Type your name: it’s what friends see on bills.');
      return;
    }
    if (cleanUpi && !UPI_ID.test(cleanUpi)) {
      setUpiErr(true);
      return;
    }
    run(() => finishProfile(cleanName, cleanUpi));
  }

  let body;
  if (step === 'email') {
    body = (
      <>
        <Txt variant="poster" accessibilityRole="header" style={styles.title}>
          Sign in
        </Txt>
        <Txt variant="body" color={colors.inkSoft} style={styles.lead}>
          We’ll email you a six-digit code. No password to remember.
        </Txt>
        <Txt variant="label" nativeID="emailLabel" style={styles.label}>
          Your email
        </Txt>
        <View style={[styles.box, err ? styles.boxErr : null]}>
          <TextInput
            value={email}
            onChangeText={(t) => {
              setEmail(t);
              if (err) setErr('');
            }}
            placeholder="you@example.com"
            placeholderTextColor={colors.inkHint}
            autoCapitalize="none"
            autoCorrect={false}
            autoComplete="email"
            textContentType="emailAddress"
            keyboardType="email-address"
            returnKeyType="send"
            autoFocus
            onSubmitEditing={askCode}
            accessibilityLabelledBy="emailLabel"
            accessibilityLabel="Your email"
            style={styles.input}
          />
        </View>
        <ErrorLine text={err} />
        <View style={styles.row}>
          <BigButton lime label={busy ? 'Sending…' : 'Send code'} height={54} onPress={askCode} disabled={busy} />
        </View>
        {SAME_ORIGIN ? (
          <View style={styles.links}>
            {/* The website's log-in, for an account with a password. It sends you back to /app. */}
            <TextLink label="Use your password instead" onPress={() => window.location.assign('/login?callbackUrl=%2Fapp')} />
          </View>
        ) : null}
      </>
    );
  } else if (step === 'code') {
    body = (
      <>
        <Txt variant="poster" accessibilityRole="header" style={styles.title}>
          Check your email
        </Txt>
        <Txt variant="body" color={colors.inkSoft} style={styles.lead}>
          We sent a code to {email.trim()}. It works once, for 10 minutes.
        </Txt>
        <Txt variant="label" nativeID="codeLabel" style={styles.label}>
          The code
        </Txt>
        <View style={[styles.codeBox, err ? styles.boxErr : null]}>
          <TextInput
            value={code}
            onChangeText={typeCode}
            placeholder="000000"
            placeholderTextColor={colors.chipEdge}
            keyboardType="number-pad"
            autoComplete="one-time-code"
            textContentType="oneTimeCode"
            maxLength={6}
            autoFocus
            accessibilityLabelledBy="codeLabel"
            accessibilityLabel="Six-digit code"
            style={styles.codeInput}
          />
        </View>
        <ErrorLine text={err} />
        <View style={styles.row}>
          <BigButton lime label={busy ? 'Checking…' : 'Sign in'} height={54} onPress={() => check()} disabled={busy} />
        </View>
        <View style={styles.links}>
          {wait > 0 ? (
            <Txt variant="label" color={colors.inkHint} accessibilityLiveRegion="polite">
              Resend in 0:{String(wait).padStart(2, '0')}
            </Txt>
          ) : (
            <TextLink label="Resend code" onPress={askCode} />
          )}
          <TextLink
            label="Use another email"
            onPress={() => {
              setErr('');
              setStep('email');
            }}
          />
        </View>
      </>
    );
  } else {
    body = (
      <>
        <Txt variant="poster" accessibilityRole="header" style={styles.title}>
          One last thing
        </Txt>
        <Txt variant="body" color={colors.inkSoft} style={styles.lead}>
          Your name is what friends see on bills. Your UPI ID is where their Pay buttons send money.
        </Txt>
        <Txt variant="label" nativeID="nameLabel" style={styles.label}>
          Your name
        </Txt>
        <View style={[styles.box, err ? styles.boxErr : null]}>
          <TextInput
            value={name}
            onChangeText={(t) => {
              setName(t);
              if (err) setErr('');
            }}
            placeholder="Riya"
            placeholderTextColor={colors.inkHint}
            maxLength={30}
            autoCapitalize="words"
            autoComplete="name"
            textContentType="name"
            returnKeyType="next"
            autoFocus
            selectTextOnFocus
            accessibilityLabelledBy="nameLabel"
            accessibilityLabel="Your name"
            style={styles.input}
          />
        </View>
        <ErrorLine text={err} />
        <Txt variant="label" nativeID="upiLabel" style={styles.label}>
          Your UPI ID{' '}
          <Txt variant="label" color={colors.inkHint}>
            (optional)
          </Txt>
        </Txt>
        <View style={[styles.box, upiErr && styles.boxErr]}>
          <TextInput
            value={upi}
            onChangeText={(t) => {
              setUpi(t);
              if (upiErr) setUpiErr(false);
            }}
            onBlur={() => setUpiErr(!!upi.trim() && !UPI_ID.test(upi.trim()))}
            placeholder="yourname@okhdfcbank"
            placeholderTextColor={colors.inkHint}
            autoCapitalize="none"
            autoCorrect={false}
            keyboardType="email-address"
            returnKeyType="done"
            onSubmitEditing={saveProfile}
            accessibilityLabelledBy="upiLabel"
            accessibilityLabel="Your UPI ID, optional"
            style={styles.input}
          />
        </View>
        <Txt
          variant="rowSub"
          color={upiErr ? colors.outText : colors.inkHint}
          accessibilityLiveRegion="polite"
          style={styles.note}>
          {upiErr
            ? 'That doesn’t look like a UPI ID. It’s a name, @, then your bank, like riya@okicici.'
            : 'You can add it later on Profile.'}
        </Txt>
        <View style={styles.row}>
          <BigButton lime label={busy ? 'Saving…' : 'Let’s go'} height={54} onPress={saveProfile} disabled={busy} />
        </View>
        <View style={styles.links}>
          <TextLink
            label="Not you? Sign out"
            onPress={() => {
              signOut();
              setErr('');
              setStep('email');
            }}
          />
        </View>
      </>
    );
  }

  return (
    <View style={{ flex: 1 }}>
      <DottedBackground />
      <ScrollView
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
        contentContainerStyle={[styles.page, { paddingTop: insets.top + 20, paddingBottom: insets.bottom + 32 }]}>
        <Logo />
        {body}
      </ScrollView>
      <StatusShade />
    </View>
  );
}

/** The server's words when something didn't work, in red under the field. */
function ErrorLine({ text }: { text: string }) {
  if (!text) return null;
  return (
    <Txt variant="rowSub" color={colors.outText} accessibilityLiveRegion="polite" style={styles.note}>
      {text}
    </Txt>
  );
}

/** A small underlined link under the button (Resend code, Use another email). */
function TextLink({ label, onPress }: { label: string; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} accessibilityRole="button" hitSlop={10}>
      <Txt variant="label" style={styles.link}>
        {label}
      </Txt>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  page: { paddingHorizontal: gutter },
  title: { marginTop: 44 },
  lead: { marginTop: 6, maxWidth: 340 },
  label: { marginTop: 26, marginBottom: 8 },
  box: {
    flexDirection: 'row',
    alignItems: 'center',
    height: 54,
    paddingHorizontal: 16,
    borderWidth: stroke.m,
    borderColor: colors.line,
    borderRadius: radius.pill,
    backgroundColor: colors.paper,
  },
  boxErr: { borderColor: colors.outText },
  input: { flex: 1, minWidth: 0, height: '100%', fontFamily: fonts.bodyBold, fontSize: 17, color: colors.ink },
  codeBox: {
    height: 72,
    justifyContent: 'center',
    borderWidth: stroke.m,
    borderColor: colors.line,
    borderRadius: radius.m,
    backgroundColor: colors.paper,
  },
  codeInput: {
    ...typeScale.amount,
    fontSize: 34,
    lineHeight: 42,
    height: '100%',
    letterSpacing: 10,
    textAlign: 'center',
    color: colors.ink,
  },
  note: { marginTop: 8 },
  row: { flexDirection: 'row', marginTop: 22 },
  links: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 20, gap: 12 },
  link: { textDecorationLine: 'underline' },
});
