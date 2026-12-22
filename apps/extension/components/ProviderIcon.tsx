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
  return <div className="cb-providers">
    {PRIMARY_PLATFORMS.map(platform => {
      const { displayName, baseUrl } = PLATFORM_CAPABILITIES[platform];
      return <a key={platform} href={baseUrl} target="_blank" rel="noopener noreferrer"
        aria-label={`Open ${displayName} in a new tab`}>
        <ProviderIcon platform={platform} />
        {platform === "gemini" ? "Gemini" : displayName}
      </a>;
    })}
  </div>;
}
