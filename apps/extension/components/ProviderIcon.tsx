import { PLATFORM_CAPABILITIES, PRIMARY_PLATFORMS, type AIPlatform } from "@contextbridge/shared-types";

const icons: Partial<Record<AIPlatform, string>> = {
  chatgpt: "openai",
  claude: "claude",
  gemini: "gemini",
  deepseek: "deepseek",
};

export function ProviderIcon({ platform }: { platform: AIPlatform | null }) {
  const icon = platform && icons[platform];
  if (!icon) return null;
  return <img className="cb-provider" width={20} height={20} alt=""
    src={`/providers/${icon}.svg`} title={PLATFORM_CAPABILITIES[platform].displayName} />;
}

export function Providers() {
  return <div className="cb-providers" aria-hidden="true">
    {PRIMARY_PLATFORMS.map(platform => <ProviderIcon key={platform} platform={platform} />)}
  </div>;
}
