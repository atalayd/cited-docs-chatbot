import { env } from "@/env";

export function Logo({ className }: { className?: string }) {
  return <img src={`${env.BASE_URL}logo.svg`} alt="" className={className} />;
}
