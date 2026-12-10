export type MartTillIdentity = {
  tillNumber: string;
  tillName: string;
};

const TILL_KEY = "mart-till-identity";

export function loadTillIdentity(): MartTillIdentity {
  if (typeof window === "undefined") {
    return { tillNumber: "", tillName: "" };
  }
  try {
    const parsed = JSON.parse(localStorage.getItem(TILL_KEY) || "") as Partial<MartTillIdentity>;
    return {
      tillNumber: String(parsed.tillNumber || "").trim(),
      tillName: String(parsed.tillName || "").trim(),
    };
  } catch {
    return { tillNumber: "", tillName: "" };
  }
}

export function saveTillIdentity(identity: MartTillIdentity) {
  localStorage.setItem(
    TILL_KEY,
    JSON.stringify({
      tillNumber: identity.tillNumber.trim(),
      tillName: identity.tillName.trim(),
    }),
  );
}

export function tillLabel(identity: { tillNumber?: string | null; tillName?: string | null } | null | undefined) {
  const name = (identity?.tillName || "").trim();
  const number = (identity?.tillNumber || "").trim();
  if (name && number && name.toUpperCase() !== number.toUpperCase()) {
    return `${name} (${number})`;
  }
  return name || number || "";
}
