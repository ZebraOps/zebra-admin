import { TracedBorder } from '@/components/ui/button-border';
import { ProForm, ProFormText } from '@ant-design/pro-components';
import { App, Button, Checkbox, Tooltip } from 'antd';
import { UserOutlined, LockOutlined, BulbOutlined, TranslationOutlined } from '@ant-design/icons';
import { useTranslation } from 'react-i18next';
import { useLocation, useNavigate } from 'react-router';
import { useAuthStore } from '@/store/auth';
import { useState, useRef } from 'react';
import type { ProFormInstance } from '@ant-design/pro-components';
import { useThemeStore } from '@/store/theme';
import { localStg } from '@/utils/storage';
import LoginBackdrop from './LoginBackdrop';

interface LoginFormValues {
  userName: string;
  password: string;
  remember?: boolean;
}

export default function LoginPage() {
  const { t, i18n } = useTranslation();
  const { message } = App.useApp();
  const navigate = useNavigate();
  const location = useLocation();
  const { login } = useAuthStore();
  const { themeScheme, setThemeScheme } = useThemeStore();
  const [loading, setLoading] = useState(false);
  const [remember, setRemember] = useState<boolean>(() => localStg.get<boolean>('rememberMe') ?? true);
  const [capsLockOn, setCapsLockOn] = useState(false);
  const isDark = themeScheme === 'dark';
  const formRef = useRef<ProFormInstance>(null);

  const initialUser = localStg.get<string>('rememberedUser') ?? '';
  const redirectFrom = (location.state as { from?: string } | null)?.from;

  const toggleLang = () => {
    const next = i18n.language === 'zh-CN' ? 'en-US' : 'zh-CN';
    void i18n.changeLanguage(next);
    localStg.set('lang', next);
  };

  const handleCapsCheck = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (typeof e.getModifierState === 'function') {
      setCapsLockOn(e.getModifierState('CapsLock'));
    }
  };

  const handleSubmit = async (values: LoginFormValues) => {
    setLoading(true);
    const success = await login(values.userName.trim(), values.password, remember);
    setLoading(false);
    if (success) {
      message.success(t('page.login.common.loginSuccess', { defaultValue: '登录成功' }));
      const dest = redirectFrom && redirectFrom !== '/login' && !redirectFrom.startsWith('/40')
        ? redirectFrom
        : '/home';
      navigate(dest, { replace: true });
    } else {
      message.error(t('page.login.loginFailed', { defaultValue: '门没开：账号或口令不对，再试一次' }));
    }
  };

  const topActionStyle: React.CSSProperties = {
    color: 'var(--zo-text-2)',
    borderRadius: 6,
    border: '1px solid var(--zo-border)',
    background: isDark ? 'rgba(25,25,25,0.75)' : 'rgba(255,255,255,0.82)',
    backdropFilter: 'blur(8px)',
  };

  return (
    <div
      style={{
        minHeight: '100dvh',
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        background: 'var(--zo-bg)',
        position: 'relative',
        overflow: 'hidden',
        fontFamily: 'var(--zb-font-sans)',
        padding: '24px 16px',
      }}
    >
      <LoginBackdrop dark={isDark} />

      {/* Top-right controls: Language + Light/Dark */}
      <div style={{ position: 'absolute', top: 20, right: 20, zIndex: 10, display: 'flex', gap: 8 }}>
        <Tooltip title={t('icon.lang', { defaultValue: '切换语言' })}>
          <Button
            type="text"
            icon={<TranslationOutlined />}
            aria-label={t('icon.lang', { defaultValue: '切换语言' })}
            onClick={toggleLang}
            style={topActionStyle}
          />
        </Tooltip>
        <Tooltip title={isDark ? t('theme.light', { defaultValue: '切换到浅色' }) : t('theme.dark', { defaultValue: '切换到深色' })}>
          <Button
            type="text"
            icon={<BulbOutlined />}
            aria-label={isDark ? '切换到浅色模式' : '切换到深色模式'}
            onClick={() => setThemeScheme(isDark ? 'light' : 'dark')}
            style={topActionStyle}
          />
        </Tooltip>
      </div>

      {/* Main Login Card */}
      <div
        className="zb-animate-blur"
        style={{
          width: '100%',
          maxWidth: 408,
          background: isDark ? 'rgba(20,20,22,0.94)' : 'rgba(255,255,255,0.96)',
          backdropFilter: 'blur(16px)',
          WebkitBackdropFilter: 'blur(16px)',
          border: '1px solid var(--zo-border)',
          borderRadius: 12,
          boxShadow: isDark
            ? '0 28px 60px -12px rgba(0,0,0,0.72)'
            : '0 24px 52px -12px rgba(10,10,10,0.10), 0 2px 6px rgba(10,10,10,0.04)',
          padding: '38px 36px 32px',
          position: 'relative',
          overflow: 'hidden',
        }}
      >
        <div className="zb-noise" style={{ position: 'absolute', inset: 0, pointerEvents: 'none' }} />

        {/* Top hairline accent stripe */}
        <div
          style={{
            position: 'absolute',
            top: 0,
            left: 0,
            right: 0,
            height: 2,
            background: 'linear-gradient(90deg, transparent, var(--zb-accent), transparent)',
            opacity: 0.65,
          }}
        />

        {/* Brand Identity */}
        <div style={{ textAlign: 'center', marginBottom: 28, position: 'relative' }}>
          <img
            className="zb-animate-scale zb-pulse-glow"
            src="/brand/zebra-avatar-flat.svg?v=3"
            alt="ZEBRA·AIOPS"
            style={{ height: 48, width: 48, display: 'inline-block', marginBottom: 14, borderRadius: 11 }}
          />
          <h1
            className="zb-animate-in zb-delay-1"
            style={{
              margin: 0,
              fontSize: 20,
              fontWeight: 700,
              letterSpacing: '0.1em',
              fontFamily: 'var(--zb-font-mono)',
              color: 'var(--zo-text-1)',
              textTransform: 'uppercase',
            }}
          >
            ZEBRA<span style={{ color: 'var(--zb-accent)' }}>·</span>AIOPS
          </h1>
          <p
            className="zb-animate-in zb-delay-2"
            style={{
              margin: '6px 0 0',
              fontSize: 13,
              fontWeight: 500,
              color: 'var(--zo-text-2)',
              letterSpacing: '0.06em',
            }}
          >
            斑马智能运维平台
          </p>
          <p
            className="zb-animate-in zb-delay-3"
            style={{
              margin: '6px 0 0',
              fontSize: 11,
              fontFamily: 'var(--zb-font-mono)',
              color: 'var(--zo-text-3)',
              letterSpacing: '0.12em',
            }}
          >
            {i18n.language === 'en-US' ? 'DISTINCTIVE CLARITY · MASTERFUL OPS' : '黑白分明 · 运维有道'}
          </p>
        </div>

        {/* Form */}
        <div className="zb-animate-in zb-delay-4">
          <ProForm<LoginFormValues>
            className="zb-login-form"
            formRef={formRef}
            initialValues={{ userName: initialUser }}
            submitter={{
              searchConfig: {
                submitText: loading
                  ? (i18n.language === 'en-US' ? 'SIGNING IN…' : '正在备马…')
                  : (i18n.language === 'en-US' ? 'SIGN IN' : '上马出发'),
              },
              render: (_, dom) => (
                <div className="zb-submit-wrap">
                  {dom[1]}
                  <TracedBorder
                    color="var(--zb-on-accent)"
                    size={44}
                    radius={8}
                    duration={4}
                    inset={1}
                    paused={loading}
                  />
                </div>
              ),
              submitButtonProps: {
                type: 'primary',
                size: 'large',
                loading,
                block: true,
                className: 'zb-btn-glow zb-btn-login',
                style: {
                  position: 'relative',
                  borderRadius: 8,
                  height: 42,
                  fontFamily: 'var(--zb-font-mono)',
                  fontSize: 13,
                  fontWeight: 600,
                  letterSpacing: '0.08em',
                  border: 'none',
                  boxShadow: loading ? 'none' : '0 4px 18px color-mix(in srgb, var(--zb-accent) 24%, transparent)',
                  transition: 'transform 160ms ease, box-shadow 200ms ease',
                },
              },
            }}
            onFinish={handleSubmit}
          >
            <ProFormText
              name="userName"
              label={<span className="zb-login__label">{i18n.language === 'en-US' ? 'ACCOUNT' : '账号'}</span>}
              fieldProps={{
                size: 'large',
                autoComplete: 'username',
                prefix: <UserOutlined style={{ color: 'var(--zo-text-2)' }} />,
                style: { borderRadius: 6, fontFamily: 'var(--zb-font-mono)', fontSize: 13 },
                onPressEnter: () => formRef.current?.submit(),
              }}
              placeholder={t('page.login.common.userNamePlaceholder', { defaultValue: '请输入用户名' })}
              rules={[{ required: true, message: t('form.userName.required', { defaultValue: '请输入用户名' }) }]}
            />
            <ProFormText.Password
              name="password"
              label={
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
                  <span className="zb-login__label">{i18n.language === 'en-US' ? 'PASSWORD' : '口令'}</span>
                  {capsLockOn && (
                    <span
                      role="status"
                      style={{
                        fontSize: 11,
                        fontFamily: 'var(--zb-font-mono)',
                        color: 'var(--zo-warning)',
                        background: 'var(--zo-warning-soft)',
                        padding: '0 6px',
                        borderRadius: 4,
                      }}
                    >
                      CAPS LOCK
                    </span>
                  )}
                </span>
              }
              fieldProps={{
                size: 'large',
                autoComplete: 'current-password',
                prefix: <LockOutlined style={{ color: 'var(--zo-text-2)' }} />,
                style: { borderRadius: 6, fontFamily: 'var(--zb-font-mono)', fontSize: 13 },
                onKeyUp: handleCapsCheck,
                onKeyDown: handleCapsCheck,
                onBlur: () => setCapsLockOn(false),
                onPressEnter: () => formRef.current?.submit(),
              }}
              placeholder={t('page.login.common.passwordPlaceholder', { defaultValue: '请输入密码' })}
              rules={[{ required: true, message: t('form.pwd.required', { defaultValue: '请输入密码' }) }]}
            />
            <div
              style={{
                marginBottom: 18,
                marginTop: 4,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 8,
              }}
            >
              <Checkbox
                checked={remember}
                onChange={(e) => setRemember(e.target.checked)}
                style={{
                  fontSize: 12.5,
                  color: 'var(--zo-text-2)',
                }}
              >
                {t('page.login.pwdLogin.rememberMe', { defaultValue: '记住我' })}
              </Checkbox>
              <span
                style={{
                  fontSize: 11.5,
                  color: 'var(--zo-text-3)',
                  fontFamily: 'var(--zb-font-mono)',
                }}
              >
                {remember
                  ? (i18n.language === 'en-US' ? 'Persistent session' : '保持登录态')
                  : (i18n.language === 'en-US' ? 'Current tab only' : '关闭浏览器即退出')}
              </span>
            </div>
          </ProForm>
        </div>

        {/* Bottom Architectural Status Line */}
        <div
          style={{
            marginTop: 22,
            paddingTop: 14,
            borderTop: '1px solid var(--zo-border)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            fontSize: 11,
            fontFamily: 'var(--zb-font-mono)',
            color: 'var(--zo-text-3)',
          }}
        >
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
            <span
              style={{
                width: 6,
                height: 6,
                borderRadius: '50%',
                background: 'var(--zo-success)',
                display: 'inline-block',
              }}
            />
            AI-NATIVE OPS CONSOLE
          </span>
          <span>RBAC · JWT · AUDIT</span>
        </div>
      </div>
    </div>
  );
}
