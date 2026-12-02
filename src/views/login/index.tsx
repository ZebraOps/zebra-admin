import { TracedBorder } from '@/components/ui/button-border';
import { ProForm, ProFormText } from '@ant-design/pro-components';
import { Button, Checkbox, message } from 'antd';
import { UserOutlined, LockOutlined, BulbOutlined } from '@ant-design/icons';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router';
import { useAuthStore } from '@/store/auth';
import { useState, useRef } from 'react';
import type { ProFormInstance } from '@ant-design/pro-components';
import { useThemeStore } from '@/store/theme';
import LoginBackdrop from './LoginBackdrop';

interface LoginFormValues {
  userName: string;
  password: string;
  remember?: boolean;
}

export default function LoginPage() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { login } = useAuthStore();
  const { themeScheme, setThemeScheme } = useThemeStore();
  const [loading, setLoading] = useState(false);
  const [remember, setRemember] = useState(true);
  const isDark = themeScheme === 'dark';
  const formRef = useRef<ProFormInstance>(null);

  const handleSubmit = async (values: LoginFormValues) => {
    setLoading(true);
    const success = await login(values.userName, values.password);
    setLoading(false);
    if (success) {
      message.success(t('page.login.loginSuccess', { defaultValue: '登录成功' }));
      navigate('/home', { replace: true });
    } else {
      // 失败提示：保留"账号或口令不对"这个事实，语气上不训人
      message.error(t('page.login.loginFailed', { defaultValue: '门没开：账号或口令不对，再试一次' }));
    }
  };

  return (
    <div
      style={{
        minHeight: '100vh',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        background: isDark ? '#0A0A0A' : '#FFFFFF',
        position: 'relative',
        overflow: 'hidden',
        fontFamily: 'var(--zb-font-sans)',
      }}
    >
      <LoginBackdrop dark={isDark} />

      {/* Theme toggle */}
      <div style={{ position: 'absolute', top: 20, right: 20, zIndex: 10 }}>
        <Button
          type="text"
          icon={<BulbOutlined />}
          onClick={() => setThemeScheme(isDark ? 'light' : 'dark')}
          style={{ color: isDark ? 'rgba(255,255,255,.4)' : 'rgba(0,0,0,.4)', borderRadius: 6 }}
        />
      </div>

      {/* Card */}
      <div
        className="zb-animate-blur"
        style={{
          width: '100%', maxWidth: 400, margin: '0 16px',
          background: isDark ? 'rgba(15,15,17,0.92)' : 'rgba(255,255,255,0.95)',
          backdropFilter: 'blur(16px)',
          WebkitBackdropFilter: 'blur(16px)',
          border: `1px solid ${isDark ? 'rgba(255,255,255,.05)' : 'rgba(0,0,0,.06)'}`,
          borderRadius: 10,
          boxShadow: isDark
            ? '0 0 0 1px rgba(20,184,166,.06), 0 24px 48px rgba(0,0,0,.6)'
            : '0 24px 48px rgba(0,0,0,.06)',
          padding: '40px 36px',
          position: 'relative',
          overflow: 'hidden',
        }}
      >
        {/* Noise overlay */}
        <div className="zb-noise" style={{ position: 'absolute', inset: 0, pointerEvents: 'none' }} />

        {/* Top accent stripe */}
        <div style={{
          position: 'absolute', top: 0, left: 0, right: 0, height: 2,
          background: 'linear-gradient(90deg, transparent, var(--zb-accent), transparent)',
          opacity: 0.5,
        }} />
        {/* Logo */}
        <div style={{ textAlign: 'center', marginBottom: 32, position: 'relative' }}>
          {/* 版式保持原样，只把图标换成小斑马头像 */}
          {/* 尺寸必须写在 style 里：全局 `img { height: auto }` 会把 height 属性吃掉，
              渲染成撑满卡片的 205px 大图（踩过）。48px 与下方 20px 标题比例协调。 */}
          <img
            className="zb-animate-scale zb-pulse-glow"
            src="/brand/zebra-avatar-flat.svg?v=3"
            alt="ZEBRA·AIOPS"
            style={{ height: 48, width: 48, display: 'inline-block', marginBottom: 14, borderRadius: 11 }}
          />
          <h1 className="zb-animate-in zb-delay-1" style={{
            margin: 0, fontSize: 20, fontWeight: 700, letterSpacing: '0.1em',
            fontFamily: 'var(--zb-font-mono)',
            color: 'var(--zo-text-1)',
            textTransform: 'uppercase',
          }}>
            ZEBRA<span style={{ color: 'var(--zb-accent)' }}>·</span>AIOPS
          </h1>
          <p className="zb-animate-in zb-delay-2" style={{
            margin: '8px 0 0', fontSize: 12,
            color: 'var(--zo-text-2)',
            letterSpacing: '0.08em',
          }}>
            斑马智能运维平台
          </p>
          <p className="zb-animate-in zb-delay-3" style={{
            margin: '8px 0 0', fontSize: 12,
            fontFamily: 'var(--zb-font-mono)',
            color: 'var(--zo-text-3)',
            letterSpacing: '0.12em',
          }}>
            {t('page.login.welcomeBack', { defaultValue: 'SIGN IN TO YOUR ACCOUNT' })}
          </p>
        </div>

        {/* Form */}
        <div className="zb-animate-in zb-delay-4">
        <ProForm<LoginFormValues>
          className="zb-login-form"
          formRef={formRef}
          submitter={{
            // 文案走 searchConfig.submitText：ProForm 会 cloneElement 覆盖 children，
            // 直接塞 children 是无效的（试过，按钮还是显示默认的"提交"）
            searchConfig: {
              submitText: loading ? '正在备马…' : '上马出发',
            },
            render: (_, dom) => (
              <div className="zb-submit-wrap">
                {dom[1]}
                {/* 边框流光：沿按钮外沿循环的高光，loading 时暂停，避免和进度圈抢注意力 */}
                <TracedBorder color="#fff" size={44} radius={8} duration={4} inset={1} paused={loading} />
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
                borderRadius: 8, height: 44,
                fontFamily: 'var(--zb-font-mono)', fontSize: 12, fontWeight: 600,
                letterSpacing: '0.1em',
                // 大明指定保留：登录按钮渐变 + 边框流光（区别于后台其它主按钮）
                background: 'linear-gradient(135deg, var(--zb-accent), var(--zb-accent-dim))',
                border: 'none',
                boxShadow: loading ? 'none' : '0 4px 20px color-mix(in srgb, var(--zb-accent) 30%, transparent)',
                transition: 'all 200ms ease',
              },
            },
          }}
          onFinish={handleSubmit}
        >
          <ProFormText
            name="userName"
            label={<span className="zb-login__label">账号</span>}
            fieldProps={{
              size: 'large',
              prefix: <UserOutlined style={{ color: 'var(--zb-accent)' }} />,
              style: { borderRadius: 6, fontFamily: 'var(--zb-font-mono)', fontSize: 13 },
              onPressEnter: () => formRef.current?.submit(),
            }}
            placeholder={t('page.login.usernamePlaceholder', { defaultValue: '请输入用户名' })}
            rules={[{ required: true, message: t('page.login.usernameRequired', { defaultValue: '请输入用户名' }) }]}
          />
          <ProFormText.Password
            name="password"
            label={<span className="zb-login__label">口令</span>}
            fieldProps={{
              size: 'large',
              prefix: <LockOutlined style={{ color: 'var(--zb-accent)' }} />,
              style: { borderRadius: 6, fontFamily: 'var(--zb-font-mono)', fontSize: 13 },
              onPressEnter: () => formRef.current?.submit(),
            }}
            placeholder={t('page.login.passwordPlaceholder', { defaultValue: '请输入密码' })}
            rules={[{ required: true, message: t('page.login.passwordRequired', { defaultValue: '请输入密码' }) }]}
          />
          <div style={{ marginBottom: 16 }}>
            <Checkbox
              checked={remember}
              onChange={e => setRemember(e.target.checked)}
              style={{ fontFamily: 'var(--zb-font-mono)', fontSize: 12, color: isDark ? 'rgba(255,255,255,.35)' : 'rgba(0,0,0,.4)' }}
            >
              {t('page.login.rememberMe', { defaultValue: '记住我' })}
            </Checkbox>
          </div>
        </ProForm>
        </div>
      </div>
    </div>
  );
}
