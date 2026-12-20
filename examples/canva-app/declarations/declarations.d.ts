// CSS Modules
declare module '*.css' {
  const styles: Record<string, string>;
  export = styles;
}

// Image assets
declare module '*.png' {
  const content: string;
  export default content;
}

declare module '*.jpg' {
  const content: string;
  export default content;
}

declare module '*.jpeg' {
  const content: string;
  export default content;
}

// The CanUp API origin @canup/ui reads at run time (see src/index.tsx)
declare var __canup_url: string | undefined;
