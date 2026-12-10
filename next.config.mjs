const nextConfig = {
  images: {
    remotePatterns: [
      { protocol: "https", hostname: "res.cloudinary.com", pathname: "/**" },
    ],
  },
  // Round 45: OT moved to /dashboard/ot (OT ของฉัน). Redirects run before
  // the middleware, so the old path never hits its deny-by-default rule.
  async redirects() {
    return [{ source: "/dashboard/attendance/ot", destination: "/dashboard/ot", permanent: false }];
  },
};

export default nextConfig;
