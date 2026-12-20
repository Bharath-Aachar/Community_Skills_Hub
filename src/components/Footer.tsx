import Link from "next/link";
import Logo from "./Logo";

interface FooterProps {
  reserveDockSpace?: boolean;
}

export default function Footer({ reserveDockSpace = false }: FooterProps) {
  const currentYear = new Date().getFullYear();

  return (
    <footer
      className={`bg-[#FFFCF7] border-t border-[#173C91]/10 text-[#101B3C] ${
        reserveDockSpace ? "pb-24 md:pb-28" : ""
      }`}
    >
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12 md:py-16">
        <div className="grid grid-cols-1 md:grid-cols-4 gap-8 lg:gap-12">
          {/* Column 1: Branding & Description */}
          <div className="md:col-span-2 space-y-4">
            <Logo />
            <p className="text-sm sm:text-base text-[#4C5673] leading-relaxed max-w-md">
              Community Skills Hub is a centralized platform for discovering,
              sharing, registering for, and tracking community events, workshops,
              hackathons, and skill-building opportunities.
            </p>
          </div>

          {/* Column 2: Navigation Links */}
          <div className="space-y-3">
            <h4 className="text-sm font-bold uppercase tracking-wider text-[#101B3C]">
              Navigation
            </h4>
            <ul className="space-y-2 text-sm">
              <li>
                <Link
                  href="/"
                  className="text-[#4C5673] hover:text-[#173C91] transition-colors"
                >
                  Home
                </Link>
              </li>
              <li>
                <Link
                  href="/#about"
                  className="text-[#4C5673] hover:text-[#173C91] transition-colors"
                >
                  About
                </Link>
              </li>
              <li>
                <Link
                  href="/login"
                  className="text-[#4C5673] hover:text-[#173C91] transition-colors"
                >
                  Log In
                </Link>
              </li>
              <li>
                <Link
                  href="/signup"
                  className="text-[#4C5673] hover:text-[#173C91] transition-colors"
                >
                  Sign Up
                </Link>
              </li>
            </ul>
          </div>

          {/* Column 3: Roles & Portals */}
          <div className="space-y-3">
            <h4 className="text-sm font-bold uppercase tracking-wider text-[#101B3C]">
              Portals
            </h4>
            <ul className="space-y-2 text-sm">
              <li>
                <Link
                  href="/explore"
                  className="text-[#4C5673] hover:text-[#173C91] transition-colors"
                >
                  Participant Experience
                </Link>
              </li>
              <li>
                <Link
                  href="/admin/login"
                  className="text-[#4C5673] hover:text-[#173C91] transition-colors"
                >
                  Organizer Experience
                </Link>
              </li>
            </ul>
          </div>
        </div>

        {/* Bottom Bar: Copyright */}
        <div className="mt-12 pt-8 border-t border-[#173C91]/10 flex flex-col sm:flex-row items-center justify-between text-xs text-[#4C5673] gap-4">
          <p>© {currentYear} Community Skills Hub. All rights reserved.</p>
          <div className="flex items-center space-x-6">
            <span className="text-[#173C91] font-semibold">Discover</span>
            <span className="text-[#737B45]">•</span>
            <span className="text-[#2563EB] font-semibold">Learn</span>
            <span className="text-[#737B45]">•</span>
            <span className="text-[#737B45] font-semibold">Connect</span>
          </div>
        </div>
      </div>
    </footer>
  );
}
