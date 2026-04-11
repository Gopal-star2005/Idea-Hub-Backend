const TYPE_FROM_CATEGORY = {
  startup: "Startup Idea",
  project: "Project",
  research: "Research",
};

const LEVEL_LABEL = {
  beginner: "Beginner",
  intermediate: "Intermediate",
  advanced: "Advanced",
};

function creatorInitials(name) {
  return String(name ?? "")
    .split(" ")
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() ?? "")
    .join("") || "CR";
}

function firstFileByMimePrefix(files, prefix) {
  if (!Array.isArray(files)) return null;
  const p = String(prefix).toLowerCase();
  return (
    files.find((x) => {
      const url = x?.url && String(x.url).trim();
      if (!url) return false;
      const mt = String(x.mimeType || "").toLowerCase();
      if (mt.startsWith(p)) return true;
      if (p === "image/" && /\.(jpe?g|png|gif|webp|svg)(\?|$)/i.test(url)) return true;
      if (p === "video/" && /\.(mp4|webm|mov|m4v)(\?|$)/i.test(url)) return true;
      return false;
    }) || null
  );
}

/** Public preview URLs for feeds (not redacted like full file list on locked detail). */
export function mediaPreviewFromFiles(files) {
  const image = firstFileByMimePrefix(files, "image/");
  const video = firstFileByMimePrefix(files, "video/");
  return {
    coverUrl: image?.url ? String(image.url) : undefined,
    videoPreviewUrl:
      !image?.url && video?.url ? String(video.url) : undefined,
  };
}

/** Map stored idea + populated creator to IdeaHub UI card */
export function ideaDocToCard(idea, creator) {
  const c =
    creator && typeof creator === "object" && creator !== null && "name" in creator
      ? creator
      : { name: "Creator" };
  const creatorUsername =
    typeof c.username === "string" && c.username.trim()
      ? String(c.username).trim().toLowerCase()
      : "";
  const creatorId = c._id ? String(c._id) : idea.creatorId ? String(idea.creatorId) : "";
  const ideaType =
    idea.ideaType && ["Startup Idea", "Project", "Research"].includes(idea.ideaType)
      ? idea.ideaType
      : TYPE_FROM_CATEGORY[idea.category] || "Project";
  const levelLabel =
    LEVEL_LABEL[idea.level] ||
    (typeof idea.level === "string" ? idea.level : "Beginner");
  const locked = !idea.isFree && Number(idea.price) > 0;
  const { coverUrl, videoPreviewUrl } = mediaPreviewFromFiles(idea.files);
  return {
    id: String(idea._id),
    title: idea.title,
    desc: idea.description,
    creator: c.name || "Creator",
    creatorUsername,
    creatorId,
    avatar: creatorInitials(c.name),
    tags: Array.isArray(idea.tags) ? idea.tags : [],
    type: ideaType,
    locked,
    price: Number(idea.price) || 0,
    views: Number(idea.views) || 0,
    likes: Number(idea.likes) || 0,
    comments: Number(idea.comments) || 0,
    branch: idea.branch || "",
    level: levelLabel,
    coverUrl,
    videoPreviewUrl,
  };
}

export function typeToCategory(type) {
  const t = String(type);
  if (t === "Startup Idea") return "startup";
  if (t === "Project") return "project";
  if (t === "Research") return "research";
  return "project";
}

export function normalizeUiLevel(level) {
  const s = String(level).toLowerCase();
  if (["beginner", "intermediate", "advanced"].includes(s)) return s;
  if (level === "Beginner") return "beginner";
  if (level === "Intermediate") return "intermediate";
  if (level === "Advanced") return "advanced";
  return "beginner";
}
