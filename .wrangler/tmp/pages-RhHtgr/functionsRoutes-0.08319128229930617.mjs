import { onRequest as __advert_details___path___ts_onRequest } from "G:\\Projects\\sewili-front-client\\functions\\advert\\details\\[[path]].ts"
import { onRequestGet as __sitemap_xml_ts_onRequestGet } from "G:\\Projects\\sewili-front-client\\functions\\sitemap.xml.ts"

export const routes = [
    {
      routePath: "/advert/details/:path*",
      mountPath: "/advert/details",
      method: "",
      middlewares: [],
      modules: [__advert_details___path___ts_onRequest],
    },
  {
      routePath: "/sitemap.xml",
      mountPath: "/",
      method: "GET",
      middlewares: [],
      modules: [__sitemap_xml_ts_onRequestGet],
    },
  ]