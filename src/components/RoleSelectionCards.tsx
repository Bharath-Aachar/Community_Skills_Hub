"use client";

import Link from "next/link";
import { Users, ShieldCheck, ArrowRight, CheckCircle2 } from "lucide-react";

export default function RoleSelectionCards() {
  return (
    <div className="w-full max-w-5xl mx-auto">
      <div className="text-center mb-6">
        <span className="inline-flex items-center px-3.5 py-1 rounded-full text-xs font-semibold tracking-wider uppercase bg-[#FFFCF7]/85 text-[#173C91] border border-white shadow-xs">
          Select Your Experience
        </span>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-6 sm:gap-8 items-stretch">
        {/* Card 1 — Participant */}
        <Link
          href="/participant"
          className="group relative flex flex-col justify-between bg-[#FFFCF7]/90 backdrop-blur-xl rounded-[2rem] p-6 sm:p-8 border border-white shadow-[0_18px_50px_-18px_rgba(16,27,60,0.14)] hover:shadow-[0_24px_60px_-16px_rgba(23,60,145,0.24)] hover:-translate-y-1 transition-all duration-300 focus:outline-none focus-visible:ring-4 focus-visible:ring-[#173C91]/30 text-left cursor-pointer"
          aria-label="Continue as Participant - Explore opportunities, register for events, and track your journey."
        >
          <div>
            <div className="flex items-center justify-between mb-5">
              <div className="w-12 h-12 rounded-2xl bg-[#173C91]/10 text-[#173C91] flex items-center justify-center group-hover:bg-[#173C91] group-hover:text-[#FFFCF7] transition-all duration-300">
                <Users className="w-6 h-6" />
              </div>
              <span className="inline-flex items-center px-3 py-1 rounded-full text-xs font-semibold bg-[#2563EB]/10 text-[#173C91]">
                Learner Portal
              </span>
            </div>

            <h2 className="text-2xl font-bold text-[#101B3C] group-hover:text-[#173C91] transition-colors duration-200">
              I&apos;m a Participant
            </h2>
            <p className="mt-2 text-[#101B3C]/70 text-sm sm:text-base leading-relaxed">
              Explore opportunities, register for events, and track your
              journey.
            </p>

            <ul className="mt-5 space-y-2.5 text-xs sm:text-sm text-[#101B3C]/80">
              <li className="flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-[#2563EB] shrink-0" />
                <span>Discover workshops, bootcamps & hackathons</span>
              </li>
              <li className="flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-[#2563EB] shrink-0" />
                <span>Track events with AI schedule & update alerts</span>
              </li>
              <li className="flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-[#2563EB] shrink-0" />
                <span>Submit external community events for approval</span>
              </li>
            </ul>
          </div>

          <div className="mt-7 pt-4 border-t border-[#173C91]/8">
            <span className="w-full inline-flex items-center justify-center gap-2 px-5 py-3.5 text-sm sm:text-base font-semibold text-[#FFFCF7] bg-[#173C91] group-hover:bg-[#2563EB] rounded-full shadow-sm transition-all duration-200">
              <span>Continue as Participant</span>
              <ArrowRight className="w-4 h-4 group-hover:translate-x-1 transition-transform duration-200" />
            </span>
          </div>
        </Link>

        {/* Card 2 — Admin / Organizer */}
        <Link
          href="/admin/login"
          className="group relative flex flex-col justify-between bg-[#FFFCF7]/90 backdrop-blur-xl rounded-[2rem] p-6 sm:p-8 border border-white shadow-[0_18px_50px_-18px_rgba(16,27,60,0.14)] hover:shadow-[0_24px_60px_-16px_rgba(115,123,69,0.26)] hover:-translate-y-1 transition-all duration-300 focus:outline-none focus-visible:ring-4 focus-visible:ring-[#737B45]/30 text-left cursor-pointer"
          aria-label="Continue as Organizer - Create events, manage participants, and organize community workshops."
        >
          <div>
            <div className="flex items-center justify-between mb-5">
              <div className="w-12 h-12 rounded-2xl bg-[#737B45]/12 text-[#737B45] flex items-center justify-center group-hover:bg-[#737B45] group-hover:text-[#FFFCF7] transition-all duration-300">
                <ShieldCheck className="w-6 h-6" />
              </div>
              <span className="inline-flex items-center px-3 py-1 rounded-full text-xs font-semibold bg-[#737B45]/12 text-[#737B45]">
                Organizer Studio
              </span>
            </div>

            <h2 className="text-2xl font-bold text-[#101B3C] group-hover:text-[#737B45] transition-colors duration-200">
              I&apos;m an Organizer
            </h2>
            <p className="mt-2 text-[#101B3C]/70 text-sm sm:text-base leading-relaxed">
              Create events, track attendance, publish announcements, and review
              submissions.
            </p>

            <ul className="mt-5 space-y-2.5 text-xs sm:text-sm text-[#101B3C]/80">
              <li className="flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-[#737B45] shrink-0" />
                <span>Launch workshops, sessions & custom posters</span>
              </li>
              <li className="flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-[#737B45] shrink-0" />
                <span>Manage rosters, waitlist & CSV attendance</span>
              </li>
              <li className="flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-[#737B45] shrink-0" />
                <span>Monitor live organizer & platform analytics</span>
              </li>
            </ul>
          </div>

          <div className="mt-7 pt-4 border-t border-[#173C91]/8">
            <span className="w-full inline-flex items-center justify-center gap-2 px-5 py-3.5 text-sm sm:text-base font-semibold text-[#FFFCF7] bg-[#101B3C] group-hover:bg-[#737B45] rounded-full shadow-sm transition-all duration-200">
              <span>Continue as Organizer</span>
              <ArrowRight className="w-4 h-4 group-hover:translate-x-1 transition-transform duration-200" />
            </span>
          </div>
        </Link>
      </div>
    </div>
  );
}
