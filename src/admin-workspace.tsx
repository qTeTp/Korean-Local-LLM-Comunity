import type { ReactNode } from "react";
import { ArrowUpRight, Inbox, Newspaper, ShieldAlert } from "lucide-react";
import { Link, NavLink } from "react-router";
import "./admin.css";

export function AdminWorkspace({
  area,
  action,
  children,
}: {
  area: "reports" | "feed";
  action?: ReactNode;
  children: ReactNode;
}) {
  const feed = area === "feed";
  const AreaIcon = feed ? Newspaper : ShieldAlert;

  return (
    <section className="admin-workspace">
      <div className="admin-heading">
        <div className="admin-heading-leading">
          <span className="admin-heading-icon"><AreaIcon size={23} aria-hidden /></span>
          <div>
            <p>관리자</p>
            <h1>{feed ? "소식 편집" : "신고 관리"}</h1>
          </div>
        </div>
        <div className="admin-heading-actions">
          <Link className="admin-link" to={feed ? "/feed" : "/community"}>
            {feed ? "공개 소식 보기" : "커뮤니티 보기"} <ArrowUpRight size={15} aria-hidden />
          </Link>
          {action}
        </div>
      </div>
      <nav className="admin-navigation" aria-label="관리자 메뉴">
        <NavLink to="/admin" end><ShieldAlert size={16} aria-hidden /> 신고 관리</NavLink>
        <NavLink to="/admin/feed" end><Newspaper size={16} aria-hidden /> 소식 편집</NavLink>
      </nav>
      {children}
    </section>
  );
}

export function AdminFilters({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: string;
  options: { value: string; label: string; count: number }[];
  onChange: (value: string) => void;
}) {
  return (
    <div className="admin-filters" role="group" aria-label={label}>
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          aria-pressed={value === option.value}
          onClick={() => onChange(option.value)}
        >
          {option.label} <span>{option.count}</span>
        </button>
      ))}
    </div>
  );
}

export function AdminEmpty({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="admin-empty">
      <Inbox size={25} aria-hidden />
      <strong>{title}</strong>
      {children}
    </div>
  );
}
