import { ReactNode } from "react";
import Logo from "@/components/Logo";

interface AuthCardProps {
  badge?: string;
  title: string;
  subtitle: string;
  children: ReactNode;
  footer?: ReactNode;
  organizerBadge?: boolean;
  maxWidthClass?: string;
}

export default function AuthCard({
  badge,
  title,
  subtitle,
  children,
  footer,
  organizerBadge = false,
  maxWidthClass = "max-w-md",
}: AuthCardProps) {
  return (
    <div
      className={`w-full ${maxWidthClass} mx-auto bg-[#FFFCF7]/95 backdrop-blur-xl rounded-3xl p-6 sm:p-8 border border-[#173C91]/12 shadow-xl shadow-[#101B3C]/6 animate-fade-in text-left transition-all duration-300`}
    >
      {/* Top Header & Branding */}
      <div className="flex flex-col items-center text-center mb-6">
        <Logo />

        {badge && (
          <span
            className={`mt-4 inline-flex items-center px-3 py-1 rounded-full text-xs font-semibold border ${
              organizerBadge
                ? "bg-[#302063] text-white border-purple-900"
                : "bg-[#F4F0FF] text-[#7543DF] border-purple-100"
            }`}
          >
            {badge}
          </span>
        )}

        <h1 className="mt-3 text-2xl sm:text-3xl font-extrabold text-[#242136] tracking-tight">
          {title}
        </h1>
        <p className="mt-1.5 text-sm text-[#64607D] leading-relaxed">
          {subtitle}
        </p>
      </div>

      {/* Main Form Area */}
      <div>{children}</div>

      {/* Optional Card Footer */}
      {footer && (
        <div className="mt-6 pt-5 border-t border-purple-50 text-center text-sm text-[#64607D]">
          {footer}
        </div>
      )}
    </div>
  );
}
