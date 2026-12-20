"use client";

import { useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import AuthCard from "@/components/auth/AuthCard";
import LoginForm from "@/components/auth/LoginForm";
import SignupForm from "@/components/auth/SignupForm";

export type ParticipantAuthTab = "login" | "signup";

interface ParticipantAuthCardProps {
  initialTab?: ParticipantAuthTab;
}

/**
 * Combined tabbed authentication card allowing participants to switch
 * seamlessly between Log In and Sign Up.
 */
export default function ParticipantAuthCard({
  initialTab = "login",
}: ParticipantAuthCardProps) {
  const searchParams = useSearchParams();
  const tabParam = searchParams.get("tab");
  const resolvedTab: ParticipantAuthTab =
    tabParam === "signup" || tabParam === "login" ? tabParam : initialTab;

  const [activeTab, setActiveTab] = useState<ParticipantAuthTab>(resolvedTab);
  const [signupStep, setSignupStep] = useState<"character" | "form">("character");
  const [prevResolvedTab, setPrevResolvedTab] =
    useState<ParticipantAuthTab>(resolvedTab);

  if (resolvedTab !== prevResolvedTab) {
    setPrevResolvedTab(resolvedTab);
    setActiveTab(resolvedTab);
    setSignupStep("character");
  }

  const isLogin = activeTab === "login";

  return (
    <AuthCard
      maxWidthClass={!isLogin && signupStep === "character" ? "max-w-2xl" : "max-w-md"}
      badge={isLogin ? "Participant Portal" : "Participant Registration"}
      title={isLogin ? "Welcome Back" : "Create Your Account"}
      subtitle={
        isLogin
          ? "Sign in to your account to continue discovering and tracking opportunities."
          : "Join Community Skills Hub to explore workshops, hackathons, and learning paths."
      }
      footer={
        <div className="space-y-2">
          <p>
            {isLogin ? "Don't have an account? " : "Already have an account? "}
            <button
              type="button"
              onClick={() => {
                setSignupStep("character");
                setActiveTab(isLogin ? "signup" : "login");
              }}
              className="font-semibold text-[#7543DF] hover:text-[#6332C9] hover:underline transition-colors cursor-pointer"
            >
              {isLogin ? "Sign Up" : "Log In"}
            </button>
          </p>
          <p className="text-xs text-[#64607D]">
            Are you a community host or workshop lead?{" "}
            <Link
              href="/admin/login"
              className="font-medium text-[#302063] hover:underline"
            >
              Organizer Sign In
            </Link>
          </p>
        </div>
      }
    >
      {/* Tab Switcher */}
      <div
        role="tablist"
        aria-label="Participant authentication options"
        className="grid grid-cols-2 p-1 mb-6 bg-[#F4F0FF] rounded-xl border border-purple-100"
      >
        <button
          type="button"
          role="tab"
          aria-selected={isLogin}
          onClick={() => setActiveTab("login")}
          className={`py-2 text-xs sm:text-sm font-semibold rounded-lg transition-all duration-150 cursor-pointer ${
            isLogin
              ? "bg-white text-[#7543DF] shadow-xs"
              : "text-[#64607D] hover:text-[#242136]"
          }`}
        >
          Log In
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={!isLogin}
          onClick={() => {
            setSignupStep("character");
            setActiveTab("signup");
          }}
          className={`py-2 text-xs sm:text-sm font-semibold rounded-lg transition-all duration-150 cursor-pointer ${
            !isLogin
              ? "bg-white text-[#7543DF] shadow-xs"
              : "text-[#64607D] hover:text-[#242136]"
          }`}
        >
          Sign Up
        </button>
      </div>

      {/* Active Form */}
      {isLogin ? (
        <LoginForm />
      ) : (
        <SignupForm
          onSwitchToLogin={() => setActiveTab("login")}
          onStepChange={(next) => setSignupStep(next)}
        />
      )}
    </AuthCard>
  );
}
