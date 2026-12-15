import React, { useState } from 'react';
import { KeyRound, Mail, ShieldAlert, UserPlus } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useI18n } from '../i18n/translations';
import { AppLanguage } from '../types/game';

interface LoginScreenProps {
  language?: AppLanguage;
  onChangeLanguage?: (lang: AppLanguage) => void;
}

export const LoginScreen: React.FC<LoginScreenProps> = ({
  language = 'en',
  onChangeLanguage,
}) => {
  const { t } = useI18n();
  const {
    isBusy,
    authError,
    authNotice,
    signInGoogle,
    signInEmail,
    registerEmail,
    sendPasswordReset,
    clearMessages,
  } = useAuth();

  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [displayName, setDisplayName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [localError, setLocalError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLocalError(null);
    if (!email.trim() || !password) {
      setLocalError(t('enterEmailPasswordErr'));
      return;
    }
    if (mode === 'register') {
      if (password.length < 6) {
        setLocalError(t('passwordLengthErr'));
        return;
      }
      await registerEmail(email, password, displayName);
    } else {
      await signInEmail(email, password);
    }
  };

  const switchMode = (next: 'login' | 'register') => {
    setMode(next);
    setLocalError(null);
    clearMessages();
  };

  const combinedError = localError || authError;

  return (
    <div className="h-screen w-screen bg-[#101419] text-[#E5E9EC] flex items-center justify-center p-4 overflow-y-auto">
      <div className="w-full max-w-md bg-[#1D252D] border border-[#35414B] rounded-sm overflow-hidden">
        {/* Header */}
        <div className="px-6 py-5 border-b border-[#35414B] bg-[#171D24]">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <span className="w-2.5 h-2.5 bg-[#86B88A] shrink-0" />
              <span className="font-mono-num text-[11px] uppercase tracking-widest text-[#9BA6AF]">
                {t('loginTerminal')}
              </span>
            </div>
            {onChangeLanguage && (
              <div className="flex items-center border border-[#35414B] rounded-sm overflow-hidden text-[10px] font-mono-num">
                <button
                  type="button"
                  onClick={() => onChangeLanguage('en')}
                  className={`px-2 py-0.5 cursor-pointer ${
                    language === 'en'
                      ? 'bg-[#86B88A] text-[#101419] font-semibold'
                      : 'bg-[#101419] text-[#9BA6AF] hover:text-[#E5E9EC]'
                  }`}
                >
                  EN
                </button>
                <button
                  type="button"
                  onClick={() => onChangeLanguage('sv')}
                  className={`px-2 py-0.5 cursor-pointer ${
                    language === 'sv'
                      ? 'bg-[#86B88A] text-[#101419] font-semibold'
                      : 'bg-[#101419] text-[#9BA6AF] hover:text-[#E5E9EC]'
                  }`}
                >
                  SV
                </button>
              </div>
            )}
          </div>
          <h1 className="font-tech text-xl font-semibold text-[#E5E9EC] mt-2">
            {t('loginTitle')}
          </h1>
          <p className="text-xs text-[#9BA6AF] mt-0.5">{t('loginSubtitle')}</p>
        </div>

        <div className="p-6 space-y-5">
          {/* Google Sign In */}
          <button
            type="button"
            disabled={isBusy}
            onClick={signInGoogle}
            className="w-full flex items-center justify-center gap-3 px-4 py-2.5 rounded-sm bg-[#E5E9EC] hover:bg-[#9BA6AF] disabled:opacity-60 text-[#101419] font-semibold text-xs transition-colors cursor-pointer"
          >
            <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
              <path
                fill="#4285F4"
                d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z"
              />
              <path
                fill="#34A853"
                d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24Z"
              />
              <path
                fill="#FBBC05"
                d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14Z"
              />
              <path
                fill="#EA4335"
                d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96Z"
              />
            </svg>
            {t('continueGoogle')}
          </button>

          <div className="relative flex items-center justify-center">
            <div className="border-t border-[#35414B] w-full" />
            <span className="bg-[#1D252D] px-3 text-[10px] font-mono-num uppercase tracking-wider text-[#687580]">
              {t('orEmail')}
            </span>
            <div className="border-t border-[#35414B] w-full" />
          </div>

          {/* Auth Mode Switch */}
          <div className="grid grid-cols-2 border border-[#35414B] rounded-sm overflow-hidden bg-[#171D24]">
            <button
              type="button"
              onClick={() => switchMode('login')}
              className={`py-2 text-xs font-medium transition-colors cursor-pointer ${
                mode === 'login'
                  ? 'bg-[#242E38] text-[#86B88A] font-semibold'
                  : 'text-[#9BA6AF] hover:text-[#E5E9EC]'
              }`}
            >
              {t('signIn')}
            </button>
            <button
              type="button"
              onClick={() => switchMode('register')}
              className={`py-2 text-xs font-medium transition-colors cursor-pointer ${
                mode === 'register'
                  ? 'bg-[#242E38] text-[#86B88A] font-semibold'
                  : 'text-[#9BA6AF] hover:text-[#E5E9EC]'
              }`}
            >
              {t('createAccount')}
            </button>
          </div>

          {combinedError && (
            <div className="p-3 rounded-sm bg-[#171D24] border border-[#C46F65] text-xs text-[#E5E9EC] flex items-start gap-2">
              <ShieldAlert className="w-4 h-4 text-[#C46F65] shrink-0 mt-0.5" />
              <span>{combinedError}</span>
            </div>
          )}

          {authNotice && (
            <div className="p-3 rounded-sm bg-[#171D24] border border-[#78A987] text-xs text-[#E5E9EC]">
              {authNotice}
            </div>
          )}

          {/* Email / Password Form */}
          <form onSubmit={handleSubmit} className="space-y-3.5">
            {mode === 'register' && (
              <div>
                <label className="block text-xs font-medium text-[#9BA6AF] mb-1">
                  {t('displayName')}
                </label>
                <input
                  type="text"
                  maxLength={80}
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  placeholder="Director Vance"
                  className="w-full bg-[#101419] border border-[#35414B] rounded-sm px-3 py-2 text-xs text-[#E5E9EC] focus:outline-none focus:border-[#86B88A]"
                />
              </div>
            )}

            <div>
              <label className="block text-xs font-medium text-[#9BA6AF] mb-1">
                {t('emailAddress')}
              </label>
              <div className="relative">
                <Mail className="w-3.5 h-3.5 text-[#687580] absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="operator@factory-empire.com"
                  className="w-full bg-[#101419] border border-[#35414B] rounded-sm pl-9 pr-3 py-2 text-xs text-[#E5E9EC] focus:outline-none focus:border-[#86B88A]"
                />
              </div>
            </div>

            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="block text-xs font-medium text-[#9BA6AF]">
                  {t('password')}
                </label>
                {mode === 'login' && (
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() => sendPasswordReset(email)}
                    className="text-[11px] text-[#C49A57] hover:underline cursor-pointer"
                  >
                    {t('forgotPassword')}
                  </button>
                )}
              </div>
              <div className="relative">
                <KeyRound className="w-3.5 h-3.5 text-[#687580] absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="password"
                  required
                  minLength={6}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                  className="w-full bg-[#101419] border border-[#35414B] rounded-sm pl-9 pr-3 py-2 text-xs text-[#E5E9EC] focus:outline-none focus:border-[#86B88A]"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={isBusy}
              className="w-full flex items-center justify-center gap-2 px-4 py-2.5 rounded-sm bg-[#86B88A] hover:bg-[#78A987] disabled:opacity-60 text-[#101419] font-semibold text-xs transition-colors cursor-pointer"
            >
              {mode === 'register' ? (
                <>
                  <UserPlus className="w-4 h-4" />
                  {t('createAccountSignIn')}
                </>
              ) : (
                <>
                  <Mail className="w-4 h-4" />
                  {t('signInEmail')}
                </>
              )}
            </button>
          </form>
        </div>
      </div>
    </div>
  );
};
