/* global chrome */
import React, { useState, useEffect } from "react";
import styled from "styled-components";
import { supabase } from "@shared/supabaseClient";
import { FREE_DOWNLOAD_LIMIT, PLANS, API_URL } from "@shared/config";

function App() {
  const [user, setUser] = useState(null);
  const [profile, setProfile] = useState(null);
  const [downloadCount, setDownloadCount] = useState(0);
  const [authMode, setAuthMode] = useState("login"); // login | signup
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [authLoading, setAuthLoading] = useState(false);
  const [authError, setAuthError] = useState("");
  const [authSuccess, setAuthSuccess] = useState("");
  const [checkoutLoading, setCheckoutLoading] = useState("");

  // Contact form state
  const [contactName, setContactName] = useState("");
  const [contactEmail, setContactEmail] = useState("");
  const [contactMsg, setContactMsg] = useState("");
  const [contactLoading, setContactLoading] = useState(false);
  const [contactSuccess, setContactSuccess] = useState("");
  const [contactError, setContactError] = useState("");

  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { init(); }, []);

  // Re-fetch profile when user comes back to this tab (e.g. after checkout)
  useEffect(() => {
    function onVisible() {
      if (document.visibilityState === "visible" && user) {
        loadProfile(user.id);
      }
    }
    document.addEventListener("visibilitychange", onVisible);
    return () => document.removeEventListener("visibilitychange", onVisible);
  }, [user]); // eslint-disable-line react-hooks/exhaustive-deps

  async function init() {
    try {
      const { data: { session } } = await supabase.auth.getSession();
      if (session?.user) {
        setUser(session.user);
        await loadProfile(session.user.id);
        await loadDownloadCount(session.user.id);
      }
    } catch {}
  }

  async function loadProfile(userId) {
    const { data } = await supabase
      .from("profiles")
      .select("*")
      .eq("id", userId)
      .single();
    if (data) setProfile(data);
  }

  async function loadDownloadCount(userId) {
    const { count } = await supabase
      .from("downloads")
      .select("*", { count: "exact", head: true })
      .eq("user_id", userId);
    setDownloadCount(count || 0);
  }

  async function handleAuth(e) {
    e.preventDefault();
    setAuthLoading(true);
    setAuthError("");
    setAuthSuccess("");

    try {
      if (authMode === "signup") {
        const { data, error } = await supabase.auth.signUp({ email, password });
        if (error) throw error;
        if (data?.user) {
          setUser(data.user);
          setAuthSuccess("Account created! You are now logged in.");
          await loadProfile(data.user.id);
          await loadDownloadCount(data.user.id);
        }
      } else {
        const { data, error } = await supabase.auth.signInWithPassword({ email, password });
        if (error) throw error;
        if (data?.user) {
          setUser(data.user);
          setAuthSuccess("Logged in successfully!");
          await loadProfile(data.user.id);
          await loadDownloadCount(data.user.id);
        }
      }
      setEmail("");
      setPassword("");
    } catch (err) {
      setAuthError(err.message || "Authentication failed");
    }

    setAuthLoading(false);
  }

  async function handleForgotPassword() {
    if (!email) {
      setAuthError("Please enter your email address first.");
      return;
    }

    setAuthLoading(true);
    setAuthError("");
    setAuthSuccess("");

    try {
      const { error } = await supabase.auth.resetPasswordForEmail(email, {
        redirectTo: API_URL + "/reset-password",
      });
      if (error) throw error;
      setAuthSuccess("Password reset link sent! Check your email.");
    } catch (err) {
      setAuthError(err.message || "Failed to send reset email");
    }

    setAuthLoading(false);
  }

  async function handleLogout() {
    await supabase.auth.signOut();
    try {
      await chrome.runtime.sendMessage({ action: "CLEAR_AUTH_STATE" });
    } catch {}
    setUser(null);
    setProfile(null);
    setDownloadCount(0);
    setAuthSuccess("");
  }

  async function handleSubscribe(plan) {
    if (!user) {
      setAuthError("Please log in first to subscribe.");
      return;
    }

    setCheckoutLoading(plan);

    try {
      const { data: { session } } = await supabase.auth.getSession();
      const r = await fetch(API_URL + "/api/create-subscription", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: "Bearer " + (session?.access_token || ""),
        },
        body: JSON.stringify({
          userId: user.id,
          email: user.email,
          plan,
        }),
      });

      if (!r.ok) {
        const err = await r.json().catch(() => ({}));
        throw new Error(err.error || "Failed to create subscription");
      }

      const { subscriptionId, keyId } = await r.json();
      if (subscriptionId) {
        const checkoutUrl = `${API_URL}/api/checkout?subscription_id=${subscriptionId}&key_id=${keyId}`;
        chrome.tabs.create({ url: checkoutUrl });
      }
    } catch (err) {
      setAuthError(err.message || "Checkout failed");
    }

    setCheckoutLoading("");
  }

  async function handleContact(e) {
    e.preventDefault();
    setContactLoading(true);
    setContactError("");
    setContactSuccess("");

    try {
      const r = await fetch("https://api.web3forms.com/submit", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          access_key: "YOUR_ACCESS_KEY_HERE",
          name: contactName,
          email: contactEmail,
          message: contactMsg,
          subject: "Any Video Downloader — Contact Form",
        }),
      });

      const data = await r.json();
      if (data.success) {
        setContactSuccess("Message sent! We'll get back to you soon.");
        setContactName("");
        setContactEmail("");
        setContactMsg("");
      } else {
        throw new Error(data.message || "Failed to send message");
      }
    } catch (err) {
      setContactError(err.message || "Failed to send message");
    }

    setContactLoading(false);
  }

  const isPro = profile?.subscription_status === "active";

  return (
    <Page>
      <Container>
        <Header>
          <HeaderIcon>&#9655;</HeaderIcon>
          <div>
            <Title>Any Video Downloader</Title>
            <Subtitle>Account & Pricing</Subtitle>
          </div>
        </Header>

        {/* ===== Auth Section ===== */}
        {!user ? (
          <Section>
            <SectionTitle>
              {authMode === "login" ? "Log In" : "Create Account"}
            </SectionTitle>

            <AuthForm onSubmit={handleAuth}>
              <Input
                type="email"
                placeholder="Email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
              />
              <Input
                type="password"
                placeholder="Password (min 6 characters)"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
                minLength={6}
              />
              <PrimaryBtn type="submit" disabled={authLoading}>
                {authLoading
                  ? "Please wait..."
                  : authMode === "login"
                  ? "Log In"
                  : "Create Account"}
              </PrimaryBtn>
            </AuthForm>

            {authMode === "login" && (
              <ForgotLink onClick={handleForgotPassword}>
                Forgot password?
              </ForgotLink>
            )}

            {authError && <ErrorMsg>{authError}</ErrorMsg>}
            {authSuccess && <SuccessMsg>{authSuccess}</SuccessMsg>}

            <SwitchText>
              {authMode === "login" ? (
                <>
                  Don't have an account?{" "}
                  <SwitchLink onClick={() => { setAuthMode("signup"); setAuthError(""); }}>
                    Sign up
                  </SwitchLink>
                </>
              ) : (
                <>
                  Already have an account?{" "}
                  <SwitchLink onClick={() => { setAuthMode("login"); setAuthError(""); }}>
                    Log in
                  </SwitchLink>
                </>
              )}
            </SwitchText>
          </Section>
        ) : (
          <Section>
            <SectionTitle>Account</SectionTitle>
            <AccountCard>
              <AccountRow>
                <AccountLabel>Email</AccountLabel>
                <AccountValue>{user.email}</AccountValue>
              </AccountRow>
              <AccountRow>
                <AccountLabel>Plan</AccountLabel>
                <AccountValue>
                  {isPro ? (
                    <ProBadge>PRO — {profile?.subscription_plan || "active"}</ProBadge>
                  ) : (
                    "Free"
                  )}
                </AccountValue>
              </AccountRow>
              <AccountRow>
                <AccountLabel>Downloads today</AccountLabel>
                <AccountValue>
                  {isPro
                    ? downloadCount + " (unlimited)"
                    : downloadCount + " / " + FREE_DOWNLOAD_LIMIT + " per day"}
                </AccountValue>
              </AccountRow>
            </AccountCard>
            <LogoutBtn onClick={handleLogout}>Log Out</LogoutBtn>
            {authSuccess && <SuccessMsg>{authSuccess}</SuccessMsg>}
          </Section>
        )}

        {/* ===== Pricing Section ===== */}
        <Section>
          <SectionTitle>{isPro ? "Your Plan" : "Upgrade to Pro"}</SectionTitle>
          <SectionDesc>
            {isPro
              ? "You are on the Pro plan. Enjoy unlimited downloads!"
              : `Unlock unlimited video downloads from multiple platforms including Telegram. Free plan includes ${FREE_DOWNLOAD_LIMIT} downloads per day.`}
          </SectionDesc>

          <PricingGrid>
            <PricingCard $active={isPro && profile?.subscription_plan === "monthly"}>
              {isPro && profile?.subscription_plan === "monthly" && (
                <CurrentPlanBadge>CURRENT PLAN</CurrentPlanBadge>
              )}
              <PlanName>Monthly</PlanName>
              <PlanPrice>{PLANS.monthly.label}</PlanPrice>
              <PlanDesc>Billed monthly</PlanDesc>
              <PlanFeatures>
                <li>Unlimited downloads</li>
                <li>All supported sites</li>
                <li>Priority support</li>
              </PlanFeatures>
              {isPro && profile?.subscription_plan === "monthly" ? (
                <ActivePlanBtn disabled>Active</ActivePlanBtn>
              ) : isPro ? (
                <InactivePlanBtn disabled>-</InactivePlanBtn>
              ) : (
                <PrimaryBtn
                  onClick={() => handleSubscribe("monthly")}
                  disabled={!!checkoutLoading}
                >
                  {checkoutLoading === "monthly" ? "Redirecting..." : "Subscribe Monthly"}
                </PrimaryBtn>
              )}
            </PricingCard>

            <PricingCard $highlight={!isPro || profile?.subscription_plan === "annual"} $active={isPro && profile?.subscription_plan === "annual"}>
              {isPro && profile?.subscription_plan === "annual" ? (
                <CurrentPlanBadge>CURRENT PLAN</CurrentPlanBadge>
              ) : (
                <PopularBadge>BEST VALUE</PopularBadge>
              )}
              <PlanName>Annual</PlanName>
              <PlanPrice>{PLANS.annual.label}</PlanPrice>
              <PlanDesc>Save 44% vs monthly</PlanDesc>
              <PlanFeatures>
                <li>Unlimited downloads</li>
                <li>All supported sites</li>
                <li>Priority support</li>
              </PlanFeatures>
              {isPro && profile?.subscription_plan === "annual" ? (
                <ActivePlanBtn disabled>Active</ActivePlanBtn>
              ) : isPro ? (
                <InactivePlanBtn disabled>-</InactivePlanBtn>
              ) : (
                <PrimaryBtn
                  onClick={() => handleSubscribe("annual")}
                  disabled={!!checkoutLoading}
                >
                  {checkoutLoading === "annual" ? "Redirecting..." : "Subscribe Annual"}
                </PrimaryBtn>
              )}
            </PricingCard>
          </PricingGrid>

          {!isPro && (
            <NoCancelNote>No cancellation available. All sales are final.</NoCancelNote>
          )}

          {authError && <ErrorMsg>{authError}</ErrorMsg>}

          {!user && !isPro && (
            <LoginNote>
              Please log in or create an account above before subscribing.
            </LoginNote>
          )}
        </Section>

        {/* ===== Contact / Help Section ===== */}
        <Section>
          <SectionTitle>Contact / Help</SectionTitle>
          <SectionDesc>
            Have a question or need help? Send us a message and we'll get back to you.
          </SectionDesc>

          <AuthForm onSubmit={handleContact}>
            <Input
              type="text"
              placeholder="Your name"
              value={contactName}
              onChange={(e) => setContactName(e.target.value)}
              required
            />
            <Input
              type="email"
              placeholder="Your email"
              value={contactEmail}
              onChange={(e) => setContactEmail(e.target.value)}
              required
            />
            <Textarea
              placeholder="Your message"
              value={contactMsg}
              onChange={(e) => setContactMsg(e.target.value)}
              required
              rows={4}
            />
            <PrimaryBtn type="submit" disabled={contactLoading}>
              {contactLoading ? "Sending..." : "Send Message"}
            </PrimaryBtn>
          </AuthForm>

          {contactError && <ErrorMsg>{contactError}</ErrorMsg>}
          {contactSuccess && <SuccessMsg>{contactSuccess}</SuccessMsg>}
        </Section>

        <Footer>Any Video Downloader &middot; Download video from multiple sites</Footer>
      </Container>
    </Page>
  );
}

// ===== Styled Components =====

const Page = styled.div`
  min-height: 100vh;
  background-color: #0f172a;
  display: flex;
  justify-content: center;
  padding: 40px 16px;
  font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
  color: #e2e8f0;
`;

const Container = styled.div`
  width: 100%;
  max-width: 640px;
`;

const Header = styled.div`
  display: flex;
  align-items: center;
  gap: 14px;
  margin-bottom: 32px;
`;

const HeaderIcon = styled.div`
  font-size: 32px;
  color: #f43f5e;
  line-height: 1;
`;

const Title = styled.div`
  font-size: 22px;
  font-weight: 700;
  color: #f8fafc;
`;

const Subtitle = styled.div`
  font-size: 13px;
  color: #64748b;
  margin-top: 2px;
`;

const Section = styled.div`
  background-color: #1e293b;
  border: 1px solid #334155;
  border-radius: 12px;
  padding: 24px;
  margin-bottom: 24px;
`;

const SectionTitle = styled.h2`
  font-size: 18px;
  font-weight: 700;
  color: #f8fafc;
  margin: 0 0 8px;
`;

const SectionDesc = styled.p`
  font-size: 13px;
  color: #94a3b8;
  margin: 0 0 20px;
  line-height: 1.5;
`;

const AuthForm = styled.form`
  display: flex;
  flex-direction: column;
  gap: 12px;
  margin-bottom: 12px;
`;

const Input = styled.input`
  padding: 10px 14px;
  border: 1px solid #334155;
  border-radius: 8px;
  background-color: #0f172a;
  color: #e2e8f0;
  font-size: 14px;
  outline: none;

  &:focus {
    border-color: #3b82f6;
  }

  &::placeholder {
    color: #475569;
  }
`;

const Textarea = styled.textarea`
  padding: 10px 14px;
  border: 1px solid #334155;
  border-radius: 8px;
  background-color: #0f172a;
  color: #e2e8f0;
  font-size: 14px;
  font-family: inherit;
  outline: none;
  resize: vertical;
  min-height: 80px;

  &:focus {
    border-color: #3b82f6;
  }

  &::placeholder {
    color: #475569;
  }
`;

const PrimaryBtn = styled.button`
  padding: 10px 20px;
  border: none;
  border-radius: 8px;
  font-size: 14px;
  font-weight: 600;
  cursor: pointer;
  background: linear-gradient(135deg, #3b82f6, #2563eb);
  color: #fff;

  &:hover { opacity: 0.9; }
  &:disabled { opacity: 0.5; cursor: not-allowed; }
`;

const ErrorMsg = styled.div`
  margin-top: 10px;
  padding: 8px 12px;
  border-radius: 6px;
  font-size: 13px;
  background-color: #7f1d1d33;
  color: #fca5a5;
  border: 1px solid #7f1d1d;
`;

const SuccessMsg = styled.div`
  margin-top: 10px;
  padding: 8px 12px;
  border-radius: 6px;
  font-size: 13px;
  background-color: #14532d33;
  color: #86efac;
  border: 1px solid #14532d;
`;

const SwitchText = styled.div`
  font-size: 13px;
  color: #64748b;
  text-align: center;
`;

const SwitchLink = styled.span`
  color: #3b82f6;
  cursor: pointer;
  &:hover { text-decoration: underline; }
`;

const ForgotLink = styled.div`
  font-size: 12px;
  color: #3b82f6;
  cursor: pointer;
  text-align: right;
  margin-bottom: 4px;

  &:hover { text-decoration: underline; }
`;

// ===== Account Info =====

const AccountCard = styled.div`
  background-color: #0f172a;
  border: 1px solid #334155;
  border-radius: 8px;
  padding: 16px;
  margin-bottom: 12px;
`;

const AccountRow = styled.div`
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding: 6px 0;

  &:not(:last-child) {
    border-bottom: 1px solid #1e293b;
  }
`;

const AccountLabel = styled.div`
  font-size: 13px;
  color: #64748b;
`;

const AccountValue = styled.div`
  font-size: 13px;
  font-weight: 600;
  color: #e2e8f0;
`;

const ProBadge = styled.span`
  display: inline-block;
  font-size: 11px;
  font-weight: 700;
  padding: 3px 10px;
  border-radius: 4px;
  color: #fff;
  background: linear-gradient(135deg, #f59e0b, #d97706);
  letter-spacing: 0.04em;
`;

const LogoutBtn = styled.button`
  padding: 8px 16px;
  border: 1px solid #334155;
  border-radius: 8px;
  font-size: 13px;
  font-weight: 600;
  cursor: pointer;
  background: transparent;
  color: #94a3b8;

  &:hover {
    background-color: #334155;
    color: #e2e8f0;
  }
`;

// ===== Pricing =====

const PricingGrid = styled.div`
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 16px;
  margin-bottom: 16px;
`;

const PricingCard = styled.div`
  background-color: ${(p) => (p.$active ? "#0f172a" : "#0f172a")};
  border: 1px solid ${(p) => (p.$active ? "#22c55e" : p.$highlight ? "#f59e0b" : "#334155")};
  border-radius: 12px;
  padding: 20px;
  position: relative;
  display: flex;
  flex-direction: column;
  gap: 8px;
  opacity: ${(p) => (p.$active === false ? 0.5 : 1)};
`;

const PopularBadge = styled.div`
  position: absolute;
  top: -10px;
  right: 16px;
  background: linear-gradient(135deg, #f59e0b, #d97706);
  color: #fff;
  font-size: 9px;
  font-weight: 700;
  padding: 3px 10px;
  border-radius: 4px;
  letter-spacing: 0.05em;
`;

const CurrentPlanBadge = styled.div`
  position: absolute;
  top: -10px;
  right: 16px;
  background: linear-gradient(135deg, #22c55e, #16a34a);
  color: #fff;
  font-size: 9px;
  font-weight: 700;
  padding: 3px 10px;
  border-radius: 4px;
  letter-spacing: 0.05em;
`;

const ActivePlanBtn = styled.button`
  padding: 10px 20px;
  border: none;
  border-radius: 8px;
  font-size: 14px;
  font-weight: 600;
  cursor: default;
  background: linear-gradient(135deg, #22c55e, #16a34a);
  color: #fff;
  opacity: 1;

  &:disabled {
    opacity: 1;
    cursor: default;
  }
`;

const InactivePlanBtn = styled.button`
  padding: 10px 20px;
  border: 1px solid #334155;
  border-radius: 8px;
  font-size: 14px;
  font-weight: 600;
  cursor: default;
  background: transparent;
  color: #475569;

  &:disabled {
    opacity: 0.5;
    cursor: default;
  }
`;

const PlanName = styled.div`
  font-size: 16px;
  font-weight: 700;
  color: #f8fafc;
`;

const PlanPrice = styled.div`
  font-size: 28px;
  font-weight: 800;
  color: #f8fafc;
`;

const PlanDesc = styled.div`
  font-size: 12px;
  color: #64748b;
`;

const PlanFeatures = styled.ul`
  list-style: none;
  padding: 0;
  margin: 8px 0 12px;
  font-size: 12px;
  color: #94a3b8;

  li {
    padding: 3px 0;
    &::before {
      content: "\\2713 ";
      color: #22c55e;
      margin-right: 6px;
    }
  }
`;

const NoCancelNote = styled.div`
  font-size: 11px;
  color: #f87171;
  text-align: center;
  margin-bottom: 12px;
`;

const LoginNote = styled.div`
  font-size: 12px;
  color: #f59e0b;
  text-align: center;
  padding: 8px;
  background-color: #78350f22;
  border: 1px solid #78350f;
  border-radius: 6px;
`;

const Footer = styled.div`
  text-align: center;
  font-size: 12px;
  color: #475569;
  margin-top: 24px;
`;

export default App;
