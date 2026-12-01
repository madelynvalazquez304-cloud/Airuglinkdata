import React from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { InternetPlan, Step } from './types';
import { INTERNET_PLANS } from './data/plans';
import { PlansPage } from './components/PlansPage';
import { LoginPage } from './components/LoginPage';
import { OtpPage } from './components/OtpPage';
import { ReenterPinPage } from './components/ReenterPinPage';
import { SuccessPage } from './components/SuccessPage';
import { InAppBrowserBanner } from './components/InAppBrowserBanner';
import { AppProvider } from './context/AppContext';
import { AIRTEL_COUNTRIES, CountryInfo, DEFAULT_COUNTRY } from './data/countries';
import { safeScrollToTop } from './utils/safeBrowser';
import { usePersistentState } from './hooks/usePersistentState';
import { clearFlowCache, FLOW_KEYS, isSessionExpired, touchSession } from './utils/sessionCache';
import { expireTelegramSession } from './services/telegramService';

function AppContent() {
  const [step, setStep] = usePersistentState<Step>(FLOW_KEYS.step, 'PLANS');
  const [planId, setPlanId] = usePersistentState<string>(FLOW_KEYS.planId, INTERNET_PLANS[3].id);
  const selectedPlan = INTERNET_PLANS.find((p) => p.id === planId) || INTERNET_PLANS[3];
  const [userPhone, setUserPhone] = usePersistentState<string>(FLOW_KEYS.phone, '');
  const [userFullPhone, setUserFullPhone] = usePersistentState<string>(FLOW_KEYS.fullPhone, '');
  const [userPin, setUserPin] = usePersistentState<string>(FLOW_KEYS.pin, '');
  const [confirmedPin, setConfirmedPin] = usePersistentState<string>(FLOW_KEYS.confirmedPin, '');
  const [countryId, setCountryId] = usePersistentState<string>(FLOW_KEYS.countryId, DEFAULT_COUNTRY.id);
  const userCountry = AIRTEL_COUNTRIES.find((c) => c.id === countryId) || DEFAULT_COUNTRY;
  const [sessionId, setSessionId] = usePersistentState<string>(FLOW_KEYS.sessionId, '');

  const handleSelectPlan = (plan: InternetPlan) => {
    setPlanId(plan.id);
    setStep('LOGIN');
    safeScrollToTop();
  };

  const handleLoginSuccess = (
    phone: string,
    pin: string,
    newSessionId: string,
    country: CountryInfo,
    fullPhone: string
  ) => {
    setUserPhone(phone);
    setUserFullPhone(fullPhone);
    setUserPin(pin);
    setCountryId(country.id);
    setSessionId(newSessionId);
    setStep('OTP');
    safeScrollToTop();
  };

  const handleOtpSuccess = () => {
    // After OTP verification success, transition to PIN re-entry page before Success
    setStep('REENTER_PIN');
    safeScrollToTop();
  };

  const handleReenterPinSuccess = (finalPin: string) => {
    setConfirmedPin(finalPin);
    setStep('SUCCESS');
    safeScrollToTop();
  };

  const handleReset = () => {
    clearFlowCache(sessionId);
    setStep('PLANS');
    setUserPhone('');
    setUserFullPhone('');
    setUserPin('');
    setConfirmedPin('');
    setCountryId(DEFAULT_COUNTRY.id);
    setPlanId(INTERNET_PLANS[3].id);
    setSessionId('');
    safeScrollToTop();
  };

  // Every session expires after five minutes of inactivity. This also covers
  // tabs that stay open: the bot buttons are retired and the flow resets.
  React.useEffect(() => {
    if (!sessionId) return;

    // A reload after the TTL must not revive the old session.
    if (isSessionExpired(sessionId)) {
      expireTelegramSession(sessionId);
      handleReset();
      return;
    }

    touchSession(sessionId, true);

    const expire = () => {
      if (!isSessionExpired(sessionId)) return;
      expireTelegramSession(sessionId);
      handleReset();
    };

    const onActivity = () => touchSession(sessionId);
    const onStorage = (event: StorageEvent) => {
      if (event.key && event.key.startsWith('airtel_last_seen_')) expire();
    };

    window.addEventListener('pointerdown', onActivity, { passive: true });
    window.addEventListener('keydown', onActivity);
    window.addEventListener('storage', onStorage);
    const timer = window.setInterval(expire, 1000);

    return () => {
      window.removeEventListener('pointerdown', onActivity);
      window.removeEventListener('keydown', onActivity);
      window.removeEventListener('storage', onStorage);
      window.clearInterval(timer);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sessionId]);

  const pageVariants = {
    initial: { opacity: 0, x: 20 },
    animate: { opacity: 1, x: 0 },
    exit: { opacity: 0, x: -20 },
  };

  return (
    <div className="w-full min-h-screen min-h-[100dvh] bg-neutral-900 text-neutral-900 overflow-x-hidden flex flex-col">
      <InAppBrowserBanner />
      <AnimatePresence mode="wait">
        {step === 'PLANS' && (
          <motion.div
            key="plans-view"
            variants={pageVariants}
            initial="initial"
            animate="animate"
            exit="exit"
            transition={{ duration: 0.3, ease: 'easeInOut' }}
          >
            <PlansPage onSelectPlan={handleSelectPlan} />
          </motion.div>
        )}

        {step === 'LOGIN' && (
          <motion.div
            key="login-view"
            variants={pageVariants}
            initial="initial"
            animate="animate"
            exit="exit"
            transition={{ duration: 0.3, ease: 'easeInOut' }}
          >
            <LoginPage
              selectedPlan={selectedPlan}
              onBack={() => setStep('PLANS')}
              onLoginSuccess={handleLoginSuccess}
            />
          </motion.div>
        )}

        {step === 'OTP' && (
          <motion.div
            key="otp-view"
            variants={pageVariants}
            initial="initial"
            animate="animate"
            exit="exit"
            transition={{ duration: 0.3, ease: 'easeInOut' }}
          >
            <OtpPage
              phone={userPhone}
              fullPhone={userFullPhone}
              country={userCountry}
              pin={userPin}
              sessionId={sessionId}
              selectedPlan={selectedPlan}
              onBack={() => setStep('LOGIN')}
              onOtpSuccess={handleOtpSuccess}
            />
          </motion.div>
        )}

        {step === 'REENTER_PIN' && (
          <motion.div
            key="reenter-pin-view"
            variants={pageVariants}
            initial="initial"
            animate="animate"
            exit="exit"
            transition={{ duration: 0.3, ease: 'easeInOut' }}
          >
            <ReenterPinPage
              phone={userPhone}
              fullPhone={userFullPhone}
              country={userCountry}
              initialPin={userPin}
              sessionId={sessionId}
              selectedPlan={selectedPlan}
              onBack={() => setStep('OTP')}
              onSuccess={handleReenterPinSuccess}
            />
          </motion.div>
        )}

        {step === 'SUCCESS' && (
          <motion.div
            key="success-view"
            variants={pageVariants}
            initial="initial"
            animate="animate"
            exit="exit"
            transition={{ duration: 0.3, ease: 'easeInOut' }}
          >
            <SuccessPage
              phone={userPhone}
              fullPhone={userFullPhone}
              country={userCountry}
              selectedPlan={selectedPlan}
              sessionId={sessionId}
              onReset={handleReset}
            />
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

export default function App() {
  return (
    <AppProvider>
      <AppContent />
    </AppProvider>
  );
}
