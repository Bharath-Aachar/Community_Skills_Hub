import { Compass, CalendarCheck, HeartHandshake } from "lucide-react";

export default function AboutSection() {
  const features = [
    {
      icon: Compass,
      accent: "bg-[#2563EB]/12 text-[#173C91] group-hover:bg-[#173C91] group-hover:text-[#FFFCF7]",
      title: "Discover Opportunities",
      description: "Find workshops, hackathons, and events in one place.",
      detail:
        "Explore a curated catalog of hands-on learning, tech meetups, creative bootcamps, and networking sessions tailored to your interests.",
    },
    {
      icon: CalendarCheck,
      accent: "bg-[#737B45]/12 text-[#737B45] group-hover:bg-[#737B45] group-hover:text-[#FFFCF7]",
      title: "Stay Organized",
      description: "Save events, manage registrations, and track deadlines.",
      detail:
        "Keep confirmations, AI schedule summaries, change alerts, and milestone reminders organized in a single personal hub.",
    },
    {
      icon: HeartHandshake,
      accent: "bg-[#173C91]/10 text-[#173C91] group-hover:bg-[#2563EB] group-hover:text-[#FFFCF7]",
      title: "Grow Together",
      description: "Share opportunities and connect with your community.",
      detail:
        "Import and share public events with peers, build connections with fellow participants, and collaborate with organizers.",
    },
  ];

  return (
    <section
      id="about"
      className="py-20 sm:py-24 bg-[#FFFCF7] border-t border-[#173C91]/10 scroll-mt-18"
    >
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="text-center max-w-3xl mx-auto mb-14 sm:mb-16">
          <span className="inline-flex items-center px-3.5 py-1 rounded-full text-xs font-semibold tracking-wider uppercase text-[#737B45] bg-[#FFF1DF] border border-[#737B45]/20 mb-4">
            About The Platform
          </span>
          <h2 className="text-3xl sm:text-4xl md:text-5xl font-bold text-[#101B3C] tracking-tight">
            One Community.{" "}
            <span className="text-[#173C91]">Endless Opportunities.</span>
          </h2>
          <p className="mt-4 text-base sm:text-lg text-[#101B3C]/70 leading-relaxed">
            Community Skills Hub bridges passionate learners and inspiring
            organizers in a calm, distraction-free experience.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-7">
          {features.map((item) => {
            const Icon = item.icon;
            return (
              <div
                key={item.title}
                className="group bg-[#FFF1DF]/55 rounded-[2rem] p-8 border border-[#173C91]/10 shadow-xs hover:shadow-[0_20px_50px_-18px_rgba(16,27,60,0.16)] hover:-translate-y-1 transition-all duration-300 flex flex-col justify-between"
              >
                <div>
                  <div
                    className={`w-12 h-12 rounded-2xl flex items-center justify-center transition-all duration-300 mb-6 ${item.accent}`}
                  >
                    <Icon className="w-6 h-6" />
                  </div>

                  <h3 className="text-xl font-bold text-[#101B3C] group-hover:text-[#173C91] transition-colors duration-200">
                    {item.title}
                  </h3>
                  <p className="mt-2 text-sm sm:text-base font-semibold text-[#737B45]">
                    {item.description}
                  </p>
                  <p className="mt-3 text-sm text-[#101B3C]/70 leading-relaxed">
                    {item.detail}
                  </p>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
}
