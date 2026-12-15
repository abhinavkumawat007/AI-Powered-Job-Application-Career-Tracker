import {
  AreaChart,
  Area,
  XAxis,
  YAxis,
  Tooltip,
  ResponsiveContainer,
} from "recharts";

function ApplicationChart({ applications = [] }) {
  const now = new Date();
  const months = [];

  for (let i = 5; i >= 0; i--) {
    const date = new Date(now.getFullYear(), now.getMonth() - i, 1);
    months.push({
      month: date.toLocaleString("en-US", { month: "short" }),
      year: date.getFullYear(),
      monthIndex: date.getMonth(),
    });
  }

  const data = months.map((month) => {
    const count = applications.filter((application) => {
      const applicationDate = new Date(
        application.appliedDate || application.createdAt
      );
      return (
        applicationDate.getMonth() === month.monthIndex &&
        applicationDate.getFullYear() === month.year
      );
    }).length;

    return {
      month: month.month,
      applications: count,
    };
  });

  return (
    <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-6 shadow-[var(--shadow-sm)]">
      <div className="mb-6">
        <h3 className="font-semibold text-[var(--text-primary)]">
          Application activity
        </h3>

        <p className="mt-1 text-xs text-[var(--text-muted)]">
          Applications submitted over the last 6 months
        </p>
      </div>

      <div className="h-[280px] w-full">
        <ResponsiveContainer width="100%" height="100%">
          <AreaChart data={data}>
            <defs>
              <linearGradient
                id="applicationGradient"
                x1="0"
                y1="0"
                x2="0"
                y2="1"
              >
                <stop
                  offset="0%"
                  stopColor="var(--chart-stroke)"
                  stopOpacity={0.22}
                />
                <stop
                  offset="100%"
                  stopColor="var(--chart-stroke)"
                  stopOpacity={0}
                />
              </linearGradient>
            </defs>

            <XAxis
              dataKey="month"
              axisLine={false}
              tickLine={false}
              tick={{
                fill: "var(--chart-tick)",
                fontSize: 12,
              }}
            />

            <YAxis
              axisLine={false}
              tickLine={false}
              allowDecimals={false}
              tick={{
                fill: "var(--chart-tick)",
                fontSize: 12,
              }}
            />

            <Tooltip
              contentStyle={{
                background: "var(--chart-tooltip-bg)",
                border: "1px solid var(--chart-tooltip-border)",
                borderRadius: "12px",
                color: "var(--text-primary)",
              }}
            />

            <Area
              type="monotone"
              dataKey="applications"
              stroke="var(--chart-stroke)"
              strokeWidth={2}
              fill="url(#applicationGradient)"
            />
          </AreaChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}

export default ApplicationChart;
