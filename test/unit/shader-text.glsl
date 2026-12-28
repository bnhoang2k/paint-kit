// matte under an artist's sky; sea under a sun and an artist's sky, camera
#define PK_ART_BOUNCE 1

// every page; every field; every sheet
#version 300 es

// matte; matte, all options; card casting; card casting, all options; key casting; key casting, bounce, gobo; pool; pool, all options; cloth; cloth, host quality; foil; pool under a sky
LightSum light_ambient_1(Surf s, MatOut m) {
  LightSum r;
  r.diffuse = u_ambient_1_colour;
  r.spec = vec3(0.0);
  return r;
}

// matte under an artist's sky
LightSum light_artistSky_0(Surf s, MatOut m) {
  LightSum r;
  r.diffuse = vec3(0.0);
  if (u_artistSky_0_fill > 0.0) r.diffuse = u_artistSky_0_fill * pkSurroundFill(s.n);
  if (m.blur > 0.0) {
    vec3 sharp = vec3(0.0);
    if (m.blur < 1.0) {
      sharp = pkSchlick(m.f0, dot(s.n, s.view)) * pkSurroundAt(pkSurroundP(s), reflect(-s.view, s.n));
    }
    r.spec = u_artistSky_0_mirror * m.mirror * mix(sharp, pkSurroundBlur(s, m), m.blur);
  } else {
  r.spec = u_artistSky_0_mirror * m.mirror * pkSchlick(m.f0, dot(s.n, s.view)) * pkSurroundAt(pkSurroundP(s), reflect(-s.view, s.n));
  }
  return r;
}

// sea under a sun and an artist's sky, camera
LightSum light_artistSky_1(Surf s, MatOut m) {
  LightSum r;
  r.diffuse = vec3(0.0);
  if (u_artistSky_1_fill > 0.0) r.diffuse = u_artistSky_1_fill * pkSurroundFill(s.n);
  if (m.blur > 0.0) {
    vec3 sharp = vec3(0.0);
    if (m.blur < 1.0) {
      sharp = pkSurroundSpread(s, m);
    }
    r.spec = u_artistSky_1_mirror * m.mirror * mix(sharp, pkSurroundBlur(s, m), m.blur);
  } else {
  r.spec = u_artistSky_1_mirror * m.mirror * pkSurroundSpread(s, m);
  }
  return r;
}

// burning paper and its ember
LightSum light_ember_1(Surf s, MatOut m) {
  float a = pkBurnArrival(s.q, uSheetSize);
  float k = abs(a - pkBurnD) / u_ember_1_reach;
  float f = a > pkBurnD - pkBurnBand && k < 1.0 ? (1.0 - k * k) * (1.0 - k * k) : 0.0;
  LightSum r;
  r.diffuse = mix(u_ember_1_core, u_ember_1_edge, min(k, 1.0)) * (u_ember_1_level * f);
  r.spec = vec3(0.0);
  return r;
}

// matte under a glow and a hazy lamp
LightSum light_glow_0(Surf s, MatOut m) {
  vec2 sc = uSheetSize / min(uSheetSize.x, uSheetSize.y);
  vec2 c = vec2((u_glow_0_at.x - 0.5) * sc.x, (0.5 - u_glow_0_at.y) * sc.y);
  vec2 rel = (s.q - c) / u_glow_0_radius;
  float r2 = dot(rel, rel);
  float f = r2 < 1.0 ? (1.0 - r2) * (1.0 - r2) : 0.0;
  int n = int(u_glow_0_count + 0.5);
  float k = clamp(snoise(rel * 0.9 + uSeed * 0.13) * 0.5 + 0.5, 0.0, 1.0) * float(n - 1);
  int i = int(min(floor(k), float(max(n - 2, 0))));
  vec3 col = n <= 1 ? ramp(u_glow_0_hues[0]) : mixOklab(ramp(u_glow_0_hues[i]), ramp(u_glow_0_hues[i + 1]), k - float(i));
  vec3 lab = _toOklab(col);
  lab.yz *= u_glow_0_tint;
  lab.x = 0.8;
  col = max(_fromOklab(lab), 0.0) / 0.512;
  LightSum r;
  r.diffuse = col * (u_glow_0_level * f);
  r.spec = vec3(0.0);
  return r;
}

// key casting, bounce, gobo
LightSum light_key_0(Surf s, MatOut m) {
  vec3 l = normalize(u_key_0_dir);
  float lit = max((dot(s.n, l) + m.wrap) / (1.0 + m.wrap), 0.0);
  float ref = max((l.z + m.wrap) / (1.0 + m.wrap), 0.2);
  LightSum r;
  r.diffuse = u_key_0_colour * (lit / ref);
  r.spec = u_key_0_colour * specColour(m, s.n, normalize(u_key_0_specDir), s.view, u_key_0_specular);
  float g = gobo_key_0(s);
  r.diffuse *= g;
  r.spec *= g;
  return r;
}

// matte; matte, all options; card casting; card casting, all options; paper lit from behind; paper with a lamp behind; key casting; cloth; cloth, host quality; foil; film; sheen in a studio; matte, linear; matte, export; matte, tiled export; matte under a sky, camera; cloth in haze, camera; burning paper and its ember; matte, camera; exported pictures
LightSum light_key_0(Surf s, MatOut m) {
  vec3 l = normalize(u_key_0_dir);
  float lit = max((dot(s.n, l) + m.wrap) / (1.0 + m.wrap), 0.0);
  float ref = max((l.z + m.wrap) / (1.0 + m.wrap), 0.2);
  LightSum r;
  r.diffuse = u_key_0_colour * (lit / ref);
  r.spec = u_key_0_colour * specColour(m, s.n, normalize(u_key_0_specDir), s.view, u_key_0_specular);
  return r;
}

// paper lit from behind
LightSum light_key_1(Surf s, MatOut m) {
  vec3 l = normalize(u_key_1_dir);
  float lit = max((dot(s.n, l) + m.wrap) / (1.0 + m.wrap), 0.0);
  float ref = max((l.z + m.wrap) / (1.0 + m.wrap), 0.2);
  LightSum r;
  r.diffuse = u_key_1_colour * (lit / ref);
  r.spec = u_key_1_colour * specColour(m, s.n, normalize(u_key_1_specDir), s.view, u_key_1_specular);
  return r;
}

// lamp casting
LightSum light_lamp_0(Surf s, MatOut m) {
  vec3 lp = lamp_0_toSheet(u_lamp_0_at);
  vec3 ap = lamp_0_toSheet(u_lamp_0_aim);
  vec3 d = lp - vec3(s.q, s.height);
  float dist2 = max(dot(d, d), 1e-4);
  vec3 l = d * inversesqrt(dist2);
  vec3 axis = normalize(ap - lp - vec3(0.0, 0.0, 1e-6));
  float cone = smoothstep(u_lamp_0_edge.x, u_lamp_0_edge.y, dot(-l, axis));
  vec3 da = lp - ap;
  float ref2 = max(dot(da, da), 1e-4);
  float refLit = max((normalize(da).z + m.wrap) / (1.0 + m.wrap), 0.2);
  float lit = max((dot(s.n, l) + m.wrap) / (1.0 + m.wrap), 0.0);
  float k = cone * ref2 / dist2;
  LightSum r;
  r.diffuse = u_lamp_0_colour * (k * lit / refLit);
  r.spec = u_lamp_0_colour * (k * specColour(m, s.n, l, s.view, u_lamp_0_specular));
  return r;
}

// paper with a lamp behind
LightSum light_lamp_1(Surf s, MatOut m) {
  vec3 lp = lamp_1_toSheet(u_lamp_1_at);
  vec3 ap = lamp_1_toSheet(u_lamp_1_aim);
  vec3 d = lp - vec3(s.q, s.height);
  float dist2 = max(dot(d, d), 1e-4);
  vec3 l = d * inversesqrt(dist2);
  vec3 axis = normalize(ap - lp - vec3(0.0, 0.0, 1e-6));
  float cone = smoothstep(u_lamp_1_edge.x, u_lamp_1_edge.y, dot(-l, axis));
  vec3 da = lp - ap;
  float ref2 = max(dot(da, da), 1e-4);
  float lit = max((dot(-s.n, l) + m.wrap) / (1.0 + m.wrap), 0.0);
  float refLit = max((-normalize(da).z + m.wrap) / (1.0 + m.wrap), 0.2);
  float k = cone * ref2 / dist2;
  LightSum r;
  r.diffuse = u_lamp_1_colour * (k * lit / refLit);
  r.spec = vec3(0.0);
  return r;
}

// matte under a glow and a hazy lamp
LightSum light_lamp_1(Surf s, MatOut m) {
  vec3 lp = lamp_1_toSheet(u_lamp_1_at);
  vec3 ap = lamp_1_toSheet(u_lamp_1_aim);
  vec3 d = lp - vec3(s.q, s.height);
  float dist2 = max(dot(d, d), 1e-4);
  vec3 l = d * inversesqrt(dist2);
  vec3 axis = normalize(ap - lp - vec3(0.0, 0.0, 1e-6));
  float cone = smoothstep(u_lamp_1_edge.x, u_lamp_1_edge.y, dot(-l, axis));
  vec3 da = lp - ap;
  float ref2 = max(dot(da, da), 1e-4);
  float refLit = max((normalize(da).z + m.wrap) / (1.0 + m.wrap), 0.2);
  float lit = max((dot(s.n, l) + m.wrap) / (1.0 + m.wrap), 0.0);
  float k = cone * ref2 / dist2;
  LightSum r;
  r.diffuse = u_lamp_1_colour * (k * lit / refLit);
  r.spec = u_lamp_1_colour * (k * specColour(m, s.n, l, s.view, u_lamp_1_specular));
  pkAirLight += halo_lamp_1(s);
  return r;
}

// pool under a sky
LightSum light_sky_0(Surf s, MatOut m) {
  LightSum r;
  r.diffuse = vec3(0.0);
  if (u_sky_0_fill > 0.0) r.diffuse = u_sky_0_fill * pkSurroundFill(s.n);
  if (m.blur > 0.0) {
    vec3 sharp = vec3(0.0);
    if (m.blur < 1.0) {
      sharp = pkSchlick(m.f0, dot(s.n, s.view)) * pkSurroundAt(pkSurroundP(s), reflect(-s.view, s.n));
    }
    r.spec = u_sky_0_mirror * m.mirror * mix(sharp, pkSurroundBlur(s, m), m.blur);
  } else {
  r.spec = u_sky_0_mirror * m.mirror * pkSchlick(m.f0, dot(s.n, s.view)) * pkSurroundAt(pkSurroundP(s), reflect(-s.view, s.n));
  }
  return r;
}

// matte under a sky, camera; cloth in haze, camera
LightSum light_sky_1(Surf s, MatOut m) {
  LightSum r;
  r.diffuse = vec3(0.0);
  if (u_sky_1_fill > 0.0) r.diffuse = u_sky_1_fill * pkSurroundFill(s.n);
  if (m.blur > 0.0) {
    vec3 sharp = vec3(0.0);
    if (m.blur < 1.0) {
      sharp = pkSurroundSpread(s, m);
    }
    r.spec = u_sky_1_mirror * m.mirror * mix(sharp, pkSurroundBlur(s, m), m.blur);
  } else {
  r.spec = u_sky_1_mirror * m.mirror * pkSurroundSpread(s, m);
  }
  return r;
}

// foil in a studio
LightSum light_studio_0(Surf s, MatOut m) {
  LightSum r;
  r.diffuse = vec3(0.0);
  if (u_studio_0_fill > 0.0) r.diffuse = u_studio_0_fill * pkSurroundFill(s.n);
  if (m.blur > 0.0) {
    vec3 sharp = vec3(0.0);
    if (m.blur < 1.0) {
      sharp = pkSchlick(m.f0, dot(s.n, s.view)) * pkSurroundAt(pkSurroundP(s), reflect(-s.view, s.n));
    }
    r.spec = u_studio_0_mirror * m.mirror * mix(sharp, pkSurroundBlur(s, m), m.blur);
  } else {
  r.spec = u_studio_0_mirror * m.mirror * pkSchlick(m.f0, dot(s.n, s.view)) * pkSurroundAt(pkSurroundP(s), reflect(-s.view, s.n));
  }
  if (m.diffract > 0.0) {
    vec3 bd;
    vec3 bl = pkSurroundBright(bd);
    r.spec = (1.0 - m.diffract + m.diffract * 0.100000) * r.spec + m.diffract * bl * gratingSpec(m, s.n, bd, s.view, 1.0);
  }
  return r;
}

// pool in rain, soft, in a studio, camera; pool, touched, camera
LightSum light_studio_0(Surf s, MatOut m) {
  LightSum r;
  r.diffuse = vec3(0.0);
  if (u_studio_0_fill > 0.0) r.diffuse = u_studio_0_fill * pkSurroundFill(s.n);
  if (m.blur > 0.0) {
    vec3 sharp = vec3(0.0);
    if (m.blur < 1.0) {
      sharp = pkSurroundSpread(s, m);
    }
    r.spec = u_studio_0_mirror * m.mirror * mix(sharp, pkSurroundBlur(s, m), m.blur);
  } else {
  r.spec = u_studio_0_mirror * m.mirror * pkSurroundSpread(s, m);
  }
  return r;
}

// sheen in a studio
LightSum light_studio_1(Surf s, MatOut m) {
  LightSum r;
  r.diffuse = vec3(0.0);
  if (u_studio_1_fill > 0.0) r.diffuse = u_studio_1_fill * pkSurroundFill(s.n);
  if (m.blur > 0.0) {
    vec3 sharp = vec3(0.0);
    if (m.blur < 1.0) {
      sharp = pkSchlick(m.f0, dot(s.n, s.view)) * pkSurroundAt(pkSurroundP(s), reflect(-s.view, s.n));
    }
    r.spec = u_studio_1_mirror * m.mirror * mix(sharp, pkSurroundBlur(s, m), m.blur);
  } else {
  r.spec = u_studio_1_mirror * m.mirror * pkSchlick(m.f0, dot(s.n, s.view)) * pkSurroundAt(pkSurroundP(s), reflect(-s.view, s.n));
  }
  return r;
}

// sea under a sun and an artist's sky, camera
LightSum light_sun_0(Surf s, MatOut m) {
  vec3 l = normalize(u_sun_0_dir);
  float lit = max((dot(s.n, l) + m.wrap) / (1.0 + m.wrap), 0.0);
  float ref = max((l.z + m.wrap) / (1.0 + m.wrap), 0.2);
  LightSum r;
  r.diffuse = u_sun_0_colour * (lit / ref);
  r.spec = u_sun_0_colour * specColour(m, s.n, normalize(u_sun_0_specDir), s.view, u_sun_0_specular);
  if (dot(l, uUp) <= 0.0) {
    r.diffuse = vec3(0.0);
    r.spec = vec3(0.0);
  }
  return r;
}

// pool; pool, all options
LightSum light_throughWater_0(Surf s, MatOut m) {
  Surf f = s;
  f.n = vec3(0.0, 0.0, 1.0);
  f.height = 0.0;
  MatOut mf = m;
  mf.n = f.n;
  mf.spec = 0.0;
  LightSum lf = light_throughWater_0_in(f, mf);
  LightSum ls = light_throughWater_0_in(s, m);
  vec2 g = waterAt(s.q, uTime).g;
  vec2 seen = waterSeen(s.q, g);
  float tc = uTime;
  float px = 1.0 / min(uView.x, uView.y);
  float cover = 0.0;
  vec2 ly = s.q;
  if (uWaterHasLayer > 0.5) {
    ly = waterLayerSeen(s.q, g);
    cover = waterLayerOver(ly, seen).y;
  }
  float c = 1.0;
  if (cover < 1.0) c = waterCaustic(seen, tc, u_throughWater_0_ldir, uWaterIor, waterBed(seen), px);
  if (cover > 0.0) {
    float cl = waterCaustic(ly, tc, u_throughWater_0_ldir, uWaterIor, waterLayerDepth(), px);
    c = cover < 1.0 ? mix(c, cl, cover) : cl;
  }
  LightSum r;
  r.diffuse = lf.diffuse * mix(1.0, c, u_throughWater_0_caustic);
  r.spec = ls.spec;
  return r;
}

// pool; pool, all options
LightSum light_throughWater_0_in(Surf s, MatOut m) {
  vec3 l = normalize(u_throughWater_0_in_dir);
  float lit = max((dot(s.n, l) + m.wrap) / (1.0 + m.wrap), 0.0);
  float ref = max((l.z + m.wrap) / (1.0 + m.wrap), 0.2);
  LightSum r;
  r.diffuse = u_throughWater_0_in_colour * (lit / ref);
  r.spec = u_throughWater_0_in_colour * specColour(m, s.n, normalize(u_throughWater_0_in_specDir), s.view, u_throughWater_0_in_specular);
  return r;
}

// every page
MatOut matBase(Surf s) { return matBase(s, uGround); }

// pool under a sky; pool in rain, soft, in a studio, camera; pool, touched, camera; sheen in a studio; foil in a studio; matte under an artist's sky; matte under a sky, camera; cloth in haze, camera
MatOut matBase(Surf s, vec3 tone) {
  MatOut m;
  m.albedo = tone;
  m.wrap = 0.0;
  m.spec = 0.0;
  m.rough = 1.0;
  m.n = s.n;
  m.tdir = s.dir;
  m.aniso = 0.0;
  m.transmit = vec3(0.0);
  m.frost = 0.0;
  m.grating = vec4(0.0);
  m.diffract = 0.0;
  m.film = vec4(0.0);
  m.filmBase = 0.0;
  m.filmShare = 0.0;
  m.f0 = 0.0;
  m.mirror = 0.0;
  m.blur = 0.0;
  m.blurRough = -1.0;
  return m;
}

// sea under a sun and an artist's sky, camera
MatOut matBase(Surf s, vec3 tone) {
  MatOut m;
  m.albedo = tone;
  m.wrap = 0.0;
  m.spec = 0.0;
  m.rough = 1.0;
  m.n = s.n;
  m.tdir = s.dir;
  m.aniso = 0.0;
  m.transmit = vec3(0.0);
  m.frost = 0.0;
  m.grating = vec4(0.0);
  m.diffract = 0.0;
  m.film = vec4(0.0);
  m.filmBase = 0.0;
  m.filmShare = 0.0;
  m.f0 = 0.0;
  m.mirror = 0.0;
  m.glint = 0.0;
  m.glitD = 0.0;
  m.glitRate = 0.0;
  m.glitDrift = 0.0;
  m.blur = 0.0;
  m.blurRough = -1.0;
  return m;
}

// matte; matte, all options; card casting; card casting, all options; paper lit from behind; paper with a lamp behind; key casting; key casting, bounce, gobo; lamp casting; pool; pool, all options; cloth; cloth, host quality; foil; film; matte, linear; matte, export; matte, tiled export; matte under a glow and a hazy lamp; burning paper and its ember; matte, camera; exported pictures
MatOut matBase(Surf s, vec3 tone) {
  MatOut m;
  m.albedo = tone;
  m.wrap = 0.0;
  m.spec = 0.0;
  m.rough = 1.0;
  m.n = s.n;
  m.tdir = s.dir;
  m.aniso = 0.0;
  m.transmit = vec3(0.0);
  m.frost = 0.0;
  m.grating = vec4(0.0);
  m.diffract = 0.0;
  m.film = vec4(0.0);
  m.filmBase = 0.0;
  m.filmShare = 0.0;
  m.f0 = 0.0;
  m.mirror = 0.0;
  return m;
}

// cloth; cloth, host quality
MatOut mat_denim_1(Surf s) {
  MatOut m = matBase(s, u_denim_1_tone);
  float side = min(uSheetSize.x, uSheetSize.y);
  vec3 dye = u_denim_1_dye > 0.5 ? uRamp[2] : uInk;
  float warp = smoothstep(0.7, 0.9, s.dirLen);
  vec2 r = vec2(0.02 * side) / uSheetSize;
  float ring = 0.0;
  for (int i = 0; i < 8; i++) {
    float a = float(i) * 0.785398;
    ring += denim_1_h(s.uv + vec2(cos(a), sin(a)) * r);
  }
  float local = s.height - ring / 8.0;
  float crest = smoothstep(0.0, 0.0012, local);
  float cavity = mix(0.72, 1.0, smoothstep(-0.0006, 0.0002, local));
  vec2 wd = s.dir;
  vec2 tq = vec2(dot(s.rest, wd), dot(s.rest, vec2(-wd.y, wd.x))) * side;
  float abrash = snoise(tq * vec2(0.004, 0.06) + uSeed * 0.31);
  float streak = snoise(tq * vec2(0.03, 0.3) + uSeed);
  float mottle = snoise(s.rest * 2.5 + uSeed * 0.7);
  float fade = clamp(0.1 + 0.07 * mottle + 0.06 * abrash + u_denim_1_wear * 0.6 * crest + uDetail * 0.1 * streak, 0.0, 1.0);
  vec3 warpCol = mixOklab(dye, u_denim_1_tone, fade);
  vec3 weftCol = mixOklab(u_denim_1_tone, dye, clamp(0.42 + 0.06 * uDetail * streak, 0.0, 1.0));
  m.albedo = mixOklab(weftCol, warpCol, warp) * cavity;
  m.wrap = 0.35;
  m.spec = mix(0.05, 0.16, warp);
  m.rough = 0.45;
  m.aniso = 0.7;
  return printInk(m, s, 0.0, s.dir);
}

// cloth in haze, camera
MatOut mat_denim_1(Surf s) {
  MatOut m = matBase(s, u_denim_1_tone);
  float side = min(uSheetSize.x, uSheetSize.y);
  vec3 dye = u_denim_1_dye > 0.5 ? uRamp[2] : uInk;
  vec3 dv = pkDerivedRead(u_denim_1_derived, s.uv);
  float warp = dv.z;
  float crest = dv.y;
  float cavity = dv.x;
  vec2 wd = s.dir;
  vec2 tq = vec2(dot(s.rest, wd), dot(s.rest, vec2(-wd.y, wd.x))) * side;
  mat2 foot = pkFootprint();
  vec2 wa = vec2(-wd.y, wd.x);
  float abrash = min(pkDrawnOn(1.0 / (0.06 * side), foot, wa), pkDrawnOn(1.0 / (0.004 * side), foot, wd)) * snoise(tq * vec2(0.004, 0.06) + uSeed * 0.31);
  float streak = min(pkDrawnOn(1.0 / (0.3 * side), foot, wa), pkDrawnOn(1.0 / (0.03 * side), foot, wd)) * snoise(tq * vec2(0.03, 0.3) + uSeed);
  float mottle = pkDrawnRound(0.4, foot) * snoise(s.rest * 2.5 + uSeed * 0.7);
  float fade = clamp(0.1 + 0.07 * mottle + 0.06 * abrash + u_denim_1_wear * 0.6 * crest + uDetail * 0.1 * streak, 0.0, 1.0);
  vec3 warpCol = mixOklab(dye, u_denim_1_tone, fade);
  vec3 weftCol = mixOklab(u_denim_1_tone, dye, clamp(0.42 + 0.06 * uDetail * streak, 0.0, 1.0));
  m.albedo = mix(weftCol, warpCol, warp) * cavity;
  m.wrap = 0.35;
  m.spec = mix(0.05, 0.16, warp);
  m.rough = 0.45;
  m.aniso = 0.7;
  return printInk(m, s, 0.0, s.dir);
}

// film
MatOut mat_film_0(Surf s) {
  MatOut m = matBase(s, u_film_0_tone);
  if (uDetail > 0.0) {
    float side = min(uSheetSize.x, uSheetSize.y);
    vec2 p = s.rest * side * 0.333333;
    vec2 grain = vec2(snoise(p + uSeed * 0.37), snoise(p.yx + vec2(17.3, -9.1) + uSeed * 0.53));
    m.n = normalize(s.n + vec3(grain * 0.0250 * uDetail, 0.0));
  }
  bool inkDark = dot(uInk, vec3(0.2126, 0.7152, 0.0722)) < dot(u_film_0_tone, vec3(0.2126, 0.7152, 0.0722));
  m.albedo = 0.6 * mixOklab(inkDark ? uInk : u_film_0_tone, inkDark ? u_film_0_tone : uInk, 0.3);
  m.spec = 0.9;
  m.rough = u_film_0_rough;
  m.aniso = 0.0;
  m.film = vec4(mix(u_film_0_range.x, u_film_0_range.y, s.param), u_film_0_ior, u_film_0_pull, u_film_0_target);
  m.filmBase = u_film_0_base;
  m.filmShare = 1.0;
  m = printInk(m, s, 0.0, s.dir);
  m.filmShare *= 1.0 - clamp(s.ink, 0.0, 1.0);
  return m;
}

// foil in a studio
MatOut mat_foil_0(Surf s) {
  MatOut m = matBase(s, u_foil_0_tone);
  if (uDetail > 0.0) {
    float side = min(uSheetSize.x, uSheetSize.y);
    vec2 p = s.rest * side * 0.333333;
    vec2 grain = vec2(snoise(p + uSeed * 0.37), snoise(p.yx + vec2(17.3, -9.1) + uSeed * 0.53));
    m.n = normalize(s.n + vec3(grain * 0.0250 * uDetail, 0.0));
  }
  bool inkDark = dot(uInk, vec3(0.2126, 0.7152, 0.0722)) < dot(u_foil_0_tone, vec3(0.2126, 0.7152, 0.0722));
  m.albedo = 0.6 * mixOklab(inkDark ? uInk : u_foil_0_tone, inkDark ? u_foil_0_tone : uInk, 0.3);
  m.spec = 0.9;
  m.rough = u_foil_0_rough;
  m.aniso = 0.0;
  m.f0 = dot(m.albedo, vec3(0.2126, 0.7152, 0.0722));
  m.mirror = 1.000000;
  m.blur = 1.0;
  m.tdir = s.dir;
  m.grating = vec4(u_foil_0_spacing, u_foil_0_orders, u_foil_0_pull, u_foil_0_target);
  m.diffract = s.dirLen;
  m = printInk(m, s, 0.0, s.dir);
  m.diffract *= 1.0 - clamp(s.ink, 0.0, 1.0);
  return m;
}

// foil
MatOut mat_foil_0(Surf s) {
  MatOut m = matBase(s, u_foil_0_tone);
  if (uDetail > 0.0) {
    float side = min(uSheetSize.x, uSheetSize.y);
    vec2 p = s.rest * side * 0.333333;
    vec2 grain = vec2(snoise(p + uSeed * 0.37), snoise(p.yx + vec2(17.3, -9.1) + uSeed * 0.53));
    m.n = normalize(s.n + vec3(grain * 0.0250 * uDetail, 0.0));
  }
  bool inkDark = dot(uInk, vec3(0.2126, 0.7152, 0.0722)) < dot(u_foil_0_tone, vec3(0.2126, 0.7152, 0.0722));
  m.albedo = 0.6 * mixOklab(inkDark ? uInk : u_foil_0_tone, inkDark ? u_foil_0_tone : uInk, 0.3);
  m.spec = 0.9;
  m.rough = u_foil_0_rough;
  m.aniso = 0.0;
  m.tdir = s.dir;
  m.grating = vec4(u_foil_0_spacing, u_foil_0_orders, u_foil_0_pull, u_foil_0_target);
  m.diffract = s.dirLen;
  m = printInk(m, s, 0.0, s.dir);
  m.diffract *= 1.0 - clamp(s.ink, 0.0, 1.0);
  return m;
}

// cloth; cloth, host quality
MatOut mat_glass_3(Surf s) {
  MatOut m = matBase(s, u_glass_3_tone);
  float side = min(uSheetSize.x, uSheetSize.y);
  vec2 e = vec2(u_glass_3_rimWidth * side) / uSheetSize;
  float on = 0.0;
  for (int k = 0; k < 8; k++) {
    float a = float(k) * 0.78539816;
    on += glass_3_cov(s.uv + e * vec2(cos(a), sin(a)));
  }
  float rim = clamp(2.0 * (1.0 - on / 8.0), 0.0, 1.0);
  vec2 g = s.rest * side * 0.35 + uSeed * 0.41;
  float drawn = 1.0;
  vec2 etch = drawn * vec2(snoise(g), snoise(g + vec2(17.0, 5.0)));
  m.n = normalize(s.n + vec3(etch * 0.15 * uDetail, 0.0));
  bool inkDark = dot(uInk, vec3(0.2126, 0.7152, 0.0722)) < dot(u_glass_3_tone, vec3(0.2126, 0.7152, 0.0722));
  m.albedo = 0.25 * (inkDark ? u_glass_3_tone : uInk) * (1.0 + 0.3 * uDetail * etch.x);
  m.wrap = 0.3;
  m.spec = u_glass_3_gloss;
  m.rough = 0.35;
  m.transmit = vec3(u_glass_3_transmit * (1.0 + u_glass_3_rim * rim) * (1.0 + u_glass_3_etch * uDetail * etch.x));
  m.transmit *= 1.0 - clamp(s.ink, 0.0, 1.0);
  m.frost = u_glass_3_frost;
  return printInk(m, s, 0.0, s.dir);
}

// matte, tiled export
MatOut mat_matte_0(Surf s) {
  float v = pkTileNoise((s.rest + 0.5 + uExportShift) * 24.0, vec2(24.0), vec2(uSeed * 0.37)) * 0.5 + 0.5;
  MatOut m = matBase(s, u_matte_0_tone);
  m.albedo = mixOklab(u_matte_0_tone, u_matte_0_away, uDetail * 0.1 * (v - 0.5));
  m.wrap = 0.15;
  return printInk(m, s, 0.0, vec2(1.0, 0.0));
}

// matte; matte, all options; card casting; card casting, all options; key casting; key casting, bounce, gobo; lamp casting; matte under an artist's sky; matte, linear; matte, export; matte under a sky, camera; matte under a glow and a hazy lamp; matte, camera
MatOut mat_matte_0(Surf s) {
  float v = snoise(s.rest * 24.0 + uSeed * 0.37) * 0.5 + 0.5;
  MatOut m = matBase(s, u_matte_0_tone);
  m.albedo = mixOklab(u_matte_0_tone, u_matte_0_away, uDetail * 0.1 * (v - 0.5));
  m.wrap = 0.15;
  return printInk(m, s, 0.0, vec2(1.0, 0.0));
}

// pool under a sky
MatOut mat_matte_1(Surf s) {
  float v = snoise(s.rest * 24.0 + uSeed * 0.37) * 0.5 + 0.5;
  MatOut m = matBase(s, u_matte_1_tone);
  m.albedo = mixOklab(u_matte_1_tone, u_matte_1_away, uDetail * 0.1 * (v - 0.5));
  m.wrap = 0.15;
  return printInk(m, s, 0.0, vec2(1.0, 0.0));
}

// paper with a lamp behind; burning paper and its ember
MatOut mat_paper_0(Surf s) {
  MatOut m = matBase(s, u_paper_0_tone);
  float side = min(uSheetSize.x, uSheetSize.y);
  vec2 e = vec2(1.0 / side, 0.0);
  float f0 = paper_0_strands(s.rest);
  vec2 g = vec2(paper_0_strands(s.rest + e.xy), paper_0_strands(s.rest + e.yx)) - f0;
  float amt = u_paper_0_fibre * uDetail;
  m.n = normalize(vec3(s.n.xy - g * 0.9 * amt, s.n.z));
  m.albedo = mixOklab(u_paper_0_tone, u_paper_0_away, uDetail * 0.04 * f0);
  if (s.param > 0.0) {
    vec3 lab = _toOklab(m.albedo);
    lab.x *= 1.0 - paper_0_scorch(s.param);
    m.albedo = max(_fromOklab(lab), 0.0);
  }
  m.wrap = 0.2 + 0.5 * u_paper_0_translucency;
  vec2 flow = dot(g, g) > 1e-10 ? normalize(vec2(-g.y, g.x)) : vec2(1.0, 0.0);
  vec3 body = m.albedo;
  MatOut p = printInk(m, s, f0 * u_paper_0_fibre, flow);
  vec3 pass = u_paper_0_transmit * body * paper_0_thick(s.height) * (1.0 - clamp(s.ink, 0.0, 1.0));
  p.transmit = pass;
  p.frost = 0.004;
  return p;
}

// cloth; cloth, host quality
MatOut mat_paper_0(Surf s) {
  MatOut m = matBase(s, u_paper_0_tone);
  float side = min(uSheetSize.x, uSheetSize.y);
  vec2 e = vec2(1.0 / side, 0.0);
  float f0 = paper_0_strands(s.rest);
  vec2 g = vec2(paper_0_strands(s.rest + e.xy), paper_0_strands(s.rest + e.yx)) - f0;
  float amt = u_paper_0_fibre * uDetail;
  m.n = normalize(vec3(s.n.xy - g * 0.9 * amt, s.n.z));
  m.albedo = mixOklab(u_paper_0_tone, u_paper_0_away, uDetail * 0.04 * f0);
  m.wrap = 0.2 + 0.5 * u_paper_0_translucency;
  vec2 flow = dot(g, g) > 1e-10 ? normalize(vec2(-g.y, g.x)) : vec2(1.0, 0.0);
  return printInk(m, s, f0 * u_paper_0_fibre, flow);
}

// paper lit from behind
MatOut mat_paper_0(Surf s) {
  MatOut m = matBase(s, u_paper_0_tone);
  float side = min(uSheetSize.x, uSheetSize.y);
  vec2 e = vec2(1.0 / side, 0.0);
  float f0 = paper_0_strands(s.rest);
  vec2 g = vec2(paper_0_strands(s.rest + e.xy), paper_0_strands(s.rest + e.yx)) - f0;
  float amt = u_paper_0_fibre * uDetail;
  m.n = normalize(vec3(s.n.xy - g * 0.9 * amt, s.n.z));
  m.albedo = mixOklab(u_paper_0_tone, u_paper_0_away, uDetail * 0.04 * f0);
  m.wrap = 0.2 + 0.5 * u_paper_0_translucency;
  vec2 flow = dot(g, g) > 1e-10 ? normalize(vec2(-g.y, g.x)) : vec2(1.0, 0.0);
  vec3 body = m.albedo;
  MatOut p = printInk(m, s, f0 * u_paper_0_fibre, flow);
  vec3 pass = u_paper_0_transmit * body * paper_0_thick(s.height) * (1.0 - clamp(s.ink, 0.0, 1.0));
  p.transmit = pass;
  p.frost = 0.004;
  return p;
}

// cloth in haze, camera
MatOut mat_paper_0(Surf s) {
  MatOut m = matBase(s, u_paper_0_tone);
  float side = min(uSheetSize.x, uSheetSize.y);
  vec2 e = vec2(1.0 / side, 0.0);
  vec4 drawn = paper_0_drawn(side);
  float f0 = paper_0_strandsDrawn(s.rest, drawn);
  vec2 g = vec2(paper_0_strandsDrawn(s.rest + e.xy, drawn), paper_0_strandsDrawn(s.rest + e.yx, drawn)) - f0;
  float amt = u_paper_0_fibre * uDetail;
  m.n = normalize(vec3(s.n.xy - g * 0.9 * amt, s.n.z));
  m.albedo = mixOklab(u_paper_0_tone, u_paper_0_away, uDetail * 0.04 * f0);
  m.wrap = 0.2 + 0.5 * u_paper_0_translucency;
  vec2 flow = dot(g, g) > 1e-10 ? normalize(vec2(-g.y, g.x)) : vec2(1.0, 0.0);
  return printInk(m, s, f0 * u_paper_0_fibre, flow);
}

// card casting; card casting, all options
MatOut mat_paper_1(Surf s) {
  MatOut m = matBase(s, u_paper_1_tone);
  float side = min(uSheetSize.x, uSheetSize.y);
  vec2 e = vec2(1.0 / side, 0.0);
  float f0 = paper_1_strands(s.rest);
  vec2 g = vec2(paper_1_strands(s.rest + e.xy), paper_1_strands(s.rest + e.yx)) - f0;
  float amt = u_paper_1_fibre * uDetail;
  m.n = normalize(vec3(s.n.xy - g * 0.9 * amt, s.n.z));
  m.albedo = mixOklab(u_paper_1_tone, u_paper_1_away, uDetail * 0.04 * f0);
  m.wrap = 0.2 + 0.5 * u_paper_1_translucency;
  vec2 flow = dot(g, g) > 1e-10 ? normalize(vec2(-g.y, g.x)) : vec2(1.0, 0.0);
  return printInk(m, s, f0 * u_paper_1_fibre, flow);
}

// exported pictures
MatOut mat_picture_0(Surf s) {
  vec2 uv = fract(s.uv);
  MatOut m = matBase(s);
  m.albedo = picture_0_decode(texture(u_picture_0_color, uv).rgb);
  vec3 nt = texture(u_picture_0_normal, uv).xyz * 2.0 - 1.0;
  vec3 t = normalize(cross(vec3(0.0, 1.0, 0.0), s.n));
  vec3 b = cross(s.n, t);
  m.n = normalize(t * nt.x + b * nt.y + s.n * nt.z);
  m.rough = texture(u_picture_0_rough, uv).g;
  m.wrap = 0.0;
  m.aniso = 0.0;
  m.spec = u_picture_0_spec;
  return m;
}

// sheen in a studio
MatOut mat_sheen_0(Surf s) {
  MatOut m = matBase(s, u_sheen_0_tone);
  float side = min(uSheetSize.x, uSheetSize.y);
  const float SP = 0.006;
  vec2 e = vec2(SP * side) / uSheetSize;
  vec2 g = vec2(0.0);
  for (int j = -2; j <= 2; j++) {
    for (int i = -2; i <= 2; i++) {
      float h = sheen_0_h(s.uv + vec2(float(i), float(j)) * e);
      g += h * vec2(float(i), float(j));
    }
  }
  g /= 50.0 * SP;
  vec2 across = vec2(-s.dir.y, s.dir.x);
  float drawn = 1.0;
  float brush = drawn * snoise(vec2(dot(s.rest, s.dir) * side * 0.015, dot(s.rest, across) * side * 0.9) + uSeed * 0.29);
  vec3 n = vec3(-g + across * brush * 0.12 * uDetail, 1.0);
  m.n = normalize(n);
  bool inkDark = dot(uInk, vec3(0.2126, 0.7152, 0.0722)) < dot(u_sheen_0_tone, vec3(0.2126, 0.7152, 0.0722));
  m.albedo = 0.6 * mixOklab(inkDark ? uInk : u_sheen_0_tone, inkDark ? u_sheen_0_tone : uInk, 0.3);
  m.wrap = 0.0;
  m.spec = 0.9;
  m.rough = u_sheen_0_rough;
  m.aniso = u_sheen_0_aniso;
  m.f0 = dot(m.albedo, vec3(0.2126, 0.7152, 0.0722));
  m.mirror = 1.000000;
  m.blur = 1.0;
  return printInk(m, s, 0.0, s.dir);
}

// cloth; cloth, host quality
MatOut mat_sheen_2(Surf s) {
  MatOut m = matBase(s, u_sheen_2_tone);
  float side = min(uSheetSize.x, uSheetSize.y);
  const float SP = 0.006;
  vec2 e = vec2(SP * side) / uSheetSize;
  vec2 g = vec2(0.0);
  for (int j = -2; j <= 2; j++) {
    for (int i = -2; i <= 2; i++) {
      float h = sheen_2_h(s.uv + vec2(float(i), float(j)) * e);
      g += h * vec2(float(i), float(j));
    }
  }
  g /= 50.0 * SP;
  vec2 across = vec2(-s.dir.y, s.dir.x);
  float drawn = 1.0;
  float brush = drawn * snoise(vec2(dot(s.rest, s.dir) * side * 0.015, dot(s.rest, across) * side * 0.9) + uSeed * 0.29);
  vec3 n = vec3(-g + across * brush * 0.12 * uDetail, 1.0);
  m.n = normalize(n);
  bool inkDark = dot(uInk, vec3(0.2126, 0.7152, 0.0722)) < dot(u_sheen_2_tone, vec3(0.2126, 0.7152, 0.0722));
  m.albedo = 0.6 * mixOklab(inkDark ? uInk : u_sheen_2_tone, inkDark ? u_sheen_2_tone : uInk, 0.3);
  m.wrap = 0.0;
  m.spec = 0.9;
  m.rough = u_sheen_2_rough;
  m.aniso = u_sheen_2_aniso;
  return printInk(m, s, 0.0, s.dir);
}

// sea under a sun and an artist's sky, camera
MatOut mat_water_0(Surf s) {
  MatOut m = matBase(s);
  WaterSample w = pkWater(s.q, uTime, s.foot);
  m.albedo = ramp(u_water_0_body);
  m.n = normalize(vec3(-w.slope, 1.0));
  m.spec = 0.3;
  m.rough = 0.12;
  if (w.spread.x + w.spread.y > 0.0) {
    float e = mix(8.0, 128.0, 1.0 - m.rough);
    float e2 = max(2.0 / (2.0 / (e + 2.0) + w.spread.x + w.spread.y) - 2.0, 8.0);
    m.rough = 1.0 - (e2 - 8.0) / 120.0;
    m.spec *= (e2 + 2.0) / (e + 2.0);
  }
  pkSlopeSpread = w.spread;
  m.f0 = pkF0(1.33);
  m.mirror = 1.0;
  m.spec = 1.0;
  m.glint = u_water_0_glint;
  m.glitD = u_water_0_glitD;
  m.glitRate = u_water_0_glitRate;
  m.glitDrift = u_water_0_glitDrift;
  return printInk(m, s, 0.0, s.dir);
}

// pool, touched, camera
MatOut mat_water_0(Surf s) {
  MatOut m = matBase(s);
  WaterSample w = pkWater(s.q, uTime, s.foot);
  m.albedo = ramp(u_water_0_body);
  m.n = normalize(vec3(-w.slope, 1.0));
  m.spec = 0.3;
  m.rough = 0.12;
  if (w.spread.x + w.spread.y > 0.0) {
    float e = mix(8.0, 128.0, 1.0 - m.rough);
    float e2 = max(2.0 / (2.0 / (e + 2.0) + w.spread.x + w.spread.y) - 2.0, 8.0);
    m.rough = 1.0 - (e2 - 8.0) / 120.0;
    m.spec *= (e2 + 2.0) / (e + 2.0);
  }
  pkSlopeSpread = w.spread;
  m.f0 = pkF0(1.33);
  m.mirror = 1.0;
  return printInk(m, s, 0.0, s.dir);
}

// pool in rain, soft, in a studio, camera
MatOut mat_water_0(Surf s) {
  MatOut m = matBase(s);
  WaterSample w = pkWater(s.q, uTime, s.foot);
  m.albedo = ramp(u_water_0_body);
  m.n = normalize(vec3(-w.slope, 1.0));
  m.spec = 0.3;
  m.rough = 0.12;
  w.spread += u_water_0_soft;
  m.blur = 1.0;
  pkBlurVar = w.spread;
  if (w.spread.x + w.spread.y > 0.0) {
    float e = mix(8.0, 128.0, 1.0 - m.rough);
    float e2 = max(2.0 / (2.0 / (e + 2.0) + w.spread.x + w.spread.y) - 2.0, 8.0);
    m.rough = 1.0 - (e2 - 8.0) / 120.0;
    m.spec *= (e2 + 2.0) / (e + 2.0);
  }
  pkSlopeSpread = w.spread;
  m.f0 = pkF0(1.33);
  m.mirror = 1.0;
  return printInk(m, s, 0.0, s.dir);
}

// pool; pool, all options; pool under a sky
MatOut mat_water_0(Surf s) {
  MatOut m = matBase(s);
  WaterSample w = pkWater(s.q, uTime, vec2(0.0));
  vec2 seen = waterSeen(s.q, w.slope);
  m.albedo = ramp(texture(u_water_0_under, waterFloorUv(seen)).r);
  if (uWaterHasLayer > 0.5) {
    vec2 l = waterLayerOver(waterLayerSeen(s.q, w.slope), seen);
    m.albedo = mix(m.albedo, ramp(l.x), l.y);
  }
  m.n = normalize(vec3(-w.slope, 1.0));
  m.spec = 0.3;
  m.rough = 0.12;
  m.f0 = pkF0(uWaterIor);
  m.mirror = 1.0;
  return printInk(m, s, 0.0, s.dir);
}

// pool in rain, soft, in a studio, camera; pool, touched, camera; matte under a sky, camera; cloth in haze, camera; sea under a sun and an artist's sky, camera
MatOut printInk(MatOut m, Surf s, float fibre, vec2 flow) {
  float k = s.ink;
  if (fibre != 0.0) k = max(k, 0.85 * inkAt(s.uv + flow * fibre * 2.0 * uDetail / uSheetSize));
  k *= 1.0 - 0.2 * uDetail * max(fibre, 0.0);
  float inkLin = clamp(pkSheetLod(uSheetSize), 0.0, 1.0);
  m.albedo = mix(mixOklab(m.albedo, uInk, k), mix(m.albedo, uInk, k), inkLin);
  m.spec = mix(m.spec, 0.08, k);
  bool streaked = m.aniso > 0.0;
  m.rough = mix(m.rough, streaked ? 0.171499 : 0.5, k);
  if (streaked) m.aniso = mix(m.aniso, 0.0001, k);
  m.f0 = mix(m.f0, 0.040000, k);
  m.mirror = mix(m.mirror, 0.250000, k);
  m.blur = mix(m.blur, 1.0, k);
  return m;
}

// matte, camera
MatOut printInk(MatOut m, Surf s, float fibre, vec2 flow) {
  float k = s.ink;
  if (fibre != 0.0) k = max(k, 0.85 * inkAt(s.uv + flow * fibre * 2.0 * uDetail / uSheetSize));
  k *= 1.0 - 0.2 * uDetail * max(fibre, 0.0);
  float inkLin = clamp(pkSheetLod(uSheetSize), 0.0, 1.0);
  m.albedo = mix(mixOklab(m.albedo, uInk, k), mix(m.albedo, uInk, k), inkLin);
  m.spec = mix(m.spec, 0.08, k);
  bool streaked = m.aniso > 0.0;
  m.rough = mix(m.rough, streaked ? 0.171499 : 0.5, k);
  if (streaked) m.aniso = mix(m.aniso, 0.0001, k);
  return m;
}

// pool under a sky; sheen in a studio; foil in a studio; matte under an artist's sky
MatOut printInk(MatOut m, Surf s, float fibre, vec2 flow) {
  float k = s.ink;
  if (fibre != 0.0) k = max(k, 0.85 * inkAt(s.uv + flow * fibre * 2.0 * uDetail / uSheetSize));
  k *= 1.0 - 0.2 * uDetail * max(fibre, 0.0);
  m.albedo = mixOklab(m.albedo, uInk, k);
  m.spec = mix(m.spec, 0.08, k);
  bool streaked = m.aniso > 0.0;
  m.rough = mix(m.rough, streaked ? 0.171499 : 0.5, k);
  if (streaked) m.aniso = mix(m.aniso, 0.0001, k);
  m.f0 = mix(m.f0, 0.040000, k);
  m.mirror = mix(m.mirror, 0.250000, k);
  m.blur = mix(m.blur, 1.0, k);
  return m;
}

// matte; matte, all options; card casting; card casting, all options; paper lit from behind; paper with a lamp behind; key casting; key casting, bounce, gobo; lamp casting; pool; pool, all options; cloth; cloth, host quality; foil; film; matte, linear; matte, export; matte, tiled export; matte under a glow and a hazy lamp; burning paper and its ember; exported pictures
MatOut printInk(MatOut m, Surf s, float fibre, vec2 flow) {
  float k = s.ink;
  if (fibre != 0.0) k = max(k, 0.85 * inkAt(s.uv + flow * fibre * 2.0 * uDetail / uSheetSize));
  k *= 1.0 - 0.2 * uDetail * max(fibre, 0.0);
  m.albedo = mixOklab(m.albedo, uInk, k);
  m.spec = mix(m.spec, 0.08, k);
  bool streaked = m.aniso > 0.0;
  m.rough = mix(m.rough, streaked ? 0.171499 : 0.5, k);
  if (streaked) m.aniso = mix(m.aniso, 0.0001, k);
  return m;
}

// pool in rain, soft, in a studio, camera; pool, touched, camera; matte under a sky, camera; cloth in haze, camera; sea under a sun and an artist's sky, camera; matte, camera
PkHit pkCameraHit() {
  vec2 ndc = pkFrag() / uView * 2.0 - 1.0;
  PkHit h;
  h.dir = pkRayAt(ndc);
  h.q = vec2(0.0);
  h.dist = 0.0;
  h.foot = vec2(0.0);
  h.sky = 1.0;
  if (uEye.z <= 0.0 || h.dir.z >= -PK_RAY_EPS) return h;
  h.dist = -uEye.z / h.dir.z;
  h.q = uEye.xy + h.dist * h.dir.xy;
  h.sky = 0.0;
  pkFootNow = pkFootAxes(h);
  h.foot = vec2(length(pkFootNow[0]), length(pkFootNow[1]));
  return h;
}

// the field twill
TwillWeave twillWeave(vec2 q, float wales, float angle) {
  TwillWeave w;
  w.pw = sqrt(1.0 + TWILL_RATIO * TWILL_RATIO) / (4.0 * TWILL_RATIO * wales);
  w.pf = w.pw * TWILL_RATIO;
  float rot = angle - atan(TWILL_RATIO);
  w.c = mat2(cos(rot), -sin(rot), sin(rot), cos(rot)) * q;
  vec2 g = w.c / vec2(w.pw, w.pf) + vec2(hash11(uSeed * 1.3), hash11(uSeed * 2.1)) * 64.0;
  w.cell = floor(g);
  w.f = fract(g);
  w.m = mod(w.cell.x - w.cell.y, 4.0);
  return w;
}

// pool in rain, soft, in a studio, camera
Water waterAt(vec2 q, float t) {
  Water w = waterSurface(q, t, uSeed, uWaterWaves, uWaterSpeed, uWaterDepth, uDetail);
  waterRain(w, q, t, uSeed, uWaterRain.x, uWaterRain.y, mat2(0.0));
  return w;
}

// pool, touched, camera
Water waterAt(vec2 q, float t) {
  Water w = waterSurface(q, t, uSeed, uWaterWaves, uWaterSpeed, uWaterDepth, uDetail);
  waterTouch(w, q, mat2(0.0));
  return w;
}

// pool; pool, all options; pool under a sky
Water waterAt(vec2 q, float t) { return waterSurface(q, t, uSeed, uWaterWaves, uWaterSpeed, uWaterDepth, uDetail); }

// pool in rain, soft, in a studio, camera
Water waterAt(vec2 q, float t, mat2 foot) {
  Water w = waterSurface(q, t, uSeed, uWaterWaves, uWaterSpeed, uWaterDepth, uDetail, foot);
  waterRain(w, q, t, uSeed, uWaterRain.x, uWaterRain.y, foot);
  return w;
}

// pool, touched, camera
Water waterAt(vec2 q, float t, mat2 foot) {
  Water w = waterSurface(q, t, uSeed, uWaterWaves, uWaterSpeed, uWaterDepth, uDetail, foot);
  waterTouch(w, q, foot);
  return w;
}

// pool; pool, all options; pool under a sky; the field water
Water waterSurface(vec2 q, float t, float seed, float waves, float speed, float depth, float detail) {
  Water w;
  w.h = 0.0;
  w.g = vec2(0.0);
  w.hess = vec3(0.0);
  float k0 = WATER_TAU * max(waves, 0.01);
  float rate = WATER_TAU * 0.5 * speed;
  float wind = waterHash(seed * 0.37 + 1.7) * WATER_TAU;
  for (int i = 0; i < WATER_SWELL; i++) {
    float fi = float(i);
    float fj = mod(fi * 3.0, float(WATER_SWELL));
    float a = wind + ((fj + 0.5 + 0.8 * (waterHash(seed * 1.31 + fi * 7.13) - 0.5)) / float(WATER_SWELL) - 0.5) * 4.19;
    float m = mix(0.55, 1.5, (fi + 0.5 + 0.8 * (waterHash(seed * 0.71 + fi * 3.17) - 0.5)) / float(WATER_SWELL));
    float k = k0 / m;
    float steep = depth * WATER_STEEP / sqrt(float(WATER_SWELL));
    waterWave(w, q, t, vec2(cos(a), sin(a)), k, rate / sqrt(m), steep / k, waterHash(seed + fi * 11.3) * WATER_TAU);
  }
  for (int i = 0; i < WATER_RIPPLE; i++) {
    float fi = float(i);
    float a = waterHash(seed * 2.03 + fi * 5.71) * WATER_TAU;
    float m = mix(0.15, 0.3, waterHash(seed * 0.43 + fi * 9.07));
    float k = k0 / m;
    float steep = detail * depth * WATER_RIPPLE_STEEP / sqrt(float(WATER_RIPPLE));
    waterWave(w, q, t, vec2(cos(a), sin(a)), k, rate / sqrt(m), steep / k, waterHash(seed * 3.3 + fi * 13.7) * WATER_TAU);
  }
  return w;
}

// pool in rain, soft, in a studio, camera; pool, touched, camera
Water waterSurface(vec2 q, float t, float seed, float waves, float speed, float depth, float detail) { return waterSurface(q, t, seed, waves, speed, depth, detail, mat2(0.0)); }

// pool in rain, soft, in a studio, camera; pool, touched, camera
Water waterSurface(vec2 q, float t, float seed, float waves, float speed, float depth, float detail, mat2 foot) {
  Water w;
  w.h = 0.0;
  w.g = vec2(0.0);
  w.hess = vec3(0.0);
  w.v = vec2(0.0);
  float k0 = WATER_TAU * max(waves, 0.01);
  float rate = WATER_TAU * 0.5 * speed;
  float wind = waterHash(seed * 0.37 + 1.7) * WATER_TAU;
  for (int i = 0; i < WATER_SWELL; i++) {
    float fi = float(i);
    float fj = mod(fi * 3.0, float(WATER_SWELL));
    float a = wind + ((fj + 0.5 + 0.8 * (waterHash(seed * 1.31 + fi * 7.13) - 0.5)) / float(WATER_SWELL) - 0.5) * 4.19;
    float m = mix(0.55, 1.5, (fi + 0.5 + 0.8 * (waterHash(seed * 0.71 + fi * 3.17) - 0.5)) / float(WATER_SWELL));
    float k = k0 / m;
    float steep = depth * WATER_STEEP / sqrt(float(WATER_SWELL));
    vec2 dir = vec2(cos(a), sin(a));
    float drawn = pkDrawnOn(WATER_TAU / k, foot, dir);
    waterUndrawn(w, dir, steep, drawn);
    if (drawn > 0.0) waterWave(w, q, t, dir, k, rate / sqrt(m), drawn * steep / k, waterHash(seed + fi * 11.3) * WATER_TAU);
  }
  for (int i = 0; i < WATER_RIPPLE; i++) {
    float fi = float(i);
    float a = waterHash(seed * 2.03 + fi * 5.71) * WATER_TAU;
    float m = mix(0.15, 0.3, waterHash(seed * 0.43 + fi * 9.07));
    float k = k0 / m;
    float steep = detail * depth * WATER_RIPPLE_STEEP / sqrt(float(WATER_RIPPLE));
    vec2 dir = vec2(cos(a), sin(a));
    float drawn = pkDrawnOn(WATER_TAU / k, foot, dir);
    waterUndrawn(w, dir, steep, drawn);
    if (drawn > 0.0) waterWave(w, q, t, dir, k, rate / sqrt(m), drawn * steep / k, waterHash(seed * 3.3 + fi * 13.7) * WATER_TAU);
  }
  return w;
}

// pool; pool, all options; pool under a sky
WaterSample pkWater(vec2 q, float t, vec2 foot) {
  Water w = waterAt(q, t);
  return WaterSample(w.h, w.g, vec2(0.0));
}

// pool in rain, soft, in a studio, camera; pool, touched, camera
WaterSample pkWater(vec2 q, float t, vec2 foot) {
  Water w = waterAt(q, t, pkFootprint());
  return WaterSample(w.h, w.g, w.v);
}

// sea under a sun and an artist's sky, camera
WaterSample pkWater(vec2 q, float t, vec2 foot) {
  return pkWaterAt(q, t, pkFootprint());
}

// sea under a sun and an artist's sky, camera
WaterSample pkWaterAt(vec2 q, float t, mat2 F) {
  WaterSample w = WaterSample(0.0, vec2(0.0), vec2(0.0));
  pkSeaVTot = vec2(0.0);
  vec2 P = q * uSeaMetres;
  vec2 fx = F[0] * uSeaMetres, fy = F[1] * uSeaMetres;
  float wind = atan(uSeaWind.y, uSeaWind.x);
  vec2 wv = uSeaWind;
  vec2 pw = vec2(dot(P, wv), dot(P, vec2(-wv.y, wv.x)));
  float gust = clamp(1.0 + 0.5 * snoise(pw / vec2(70.0, 260.0) + uSeaSeed * 0.17) + 0.2 * snoise(pw / vec2(18.0, 60.0) - uSeaSeed * 0.31), 0.55, 1.4);
  vec2 g = vec2(0.0);
  float h = 0.0;
  vec2 v = vec2(0.0);
  vec2 vt = vec2(0.0);
  for (int i = 2; i < 64; i++) {
    vec2 steepBy = uSeaSteep;
    float fi = float(i);
    float u = (fi + 0.25 + 0.5 * expSeaHash(uSeaSeed * 1.71 + fi * 3.13)) / 64.0;
    float lam = 60.0 * pow(0.03 / 60.0, u);
    float k = 6.28318531 / lam;
    float spread = mix(0.45, 1.6, u);
    float a = wind + (expSeaHash(uSeaSeed * 0.73 + fi * 7.91) * 2.0 - 1.0) * spread;
    vec2 dir = vec2(cos(a), sin(a));
    float steep = lam > 1.0 ? 0.035 * steepBy.x : 0.042 * steepBy.y;
    float amp = steep / k;
    float omega = sqrt(9.81 * k);
    float phase = expSeaHash(uSeaSeed * 1.37 + fi * 11.3) * 6.28318531;
    if (lam < 4.0) { amp *= gust; steep *= gust; }
    float drawn = lam < 1.0 ? mix(0.15, 1.0, uDetail) : 1.0;
    float fk = max(abs(dot(fx, dir)), abs(dot(fy, dir)));
    float wr = smoothstep(2.5, 8.0, lam / max(fk, 1e-5));
    float keep = wr * wr;
    v += (1.0 - keep) * 0.5 * steep * steep * dir * dir;
    vt += 0.5 * drawn * drawn * steep * steep * dir * dir;
    if (wr > 0.0) {
      float th = dot(dir, P) * k - omega * t + phase;
      float sh = lam > 4.0 ? 1.2 : 1.0;
      float b = 0.5 + 0.5 * sin(th);
      float bk = sh > 1.0 ? pow(max(b, 0.0), sh - 1.0) : 1.0;
      h += wr * drawn * amp * (2.0 * b * bk - 1.0);
      g += wr * drawn * amp * sh * bk * cos(th) * k * dir;
    }
  }
  w.h = h / uSeaMetres;
  w.slope = g;
  w.spread = v;
  pkSeaP = P;
  pkSeaVTot = vt;
  pkSeaFoot = sqrt(max(abs(determinant(F)), 1e-20)) * uSeaMetres;
  return w;
}

// key casting, bounce, gobo
const float GOBO_MIN_Z = 0.0200;

// matte; card casting; paper lit from behind; paper with a lamp behind; key casting; key casting, bounce, gobo; lamp casting; pool; cloth; cloth, host quality; foil; film; pool under a sky; pool in rain, soft, in a studio, camera; pool, touched, camera; sheen in a studio; foil in a studio; matte under an artist's sky; matte, linear; matte, export; matte, tiled export; matte under a sky, camera; cloth in haze, camera; matte under a glow and a hazy lamp; burning paper and its ember; sea under a sun and an artist's sky, camera; matte, camera; exported pictures
const float K = 1.0;

// matte, all options; card casting, all options; pool, all options
const float K = 3.0;

// the field twill
const float PI = 3.14159265;

// pool in rain, soft, in a studio, camera; pool, touched, camera; matte under a sky, camera; cloth in haze, camera; sea under a sun and an artist's sky, camera; matte, camera
const float PK_DRAWN_HI = 8.0;

// pool in rain, soft, in a studio, camera; pool, touched, camera; matte under a sky, camera; cloth in haze, camera; sea under a sun and an artist's sky, camera; matte, camera
const float PK_DRAWN_LO = 2.5;

// film
const float PK_FILM_BASE_IOR = 1.5000;

// film
const float PK_FILM_NORM = 9.3583284e-2;

// film
const float PK_FILM_PI = 3.14159265359;

// film
const float PK_FILM_TAU = 6.28318530718;

// pool in rain, soft, in a studio, camera; pool, touched, camera; matte under a sky, camera; cloth in haze, camera; sea under a sun and an artist's sky, camera; matte, camera
const float PK_FOOT_SCALE = 1.6;

// foil; foil in a studio
const float PK_GRATING_SPREAD = 0.0500;

// cloth in haze, camera
const float PK_HORIZON_EPS = 1.0000000e-6;

// cloth in haze, camera
const float PK_HORIZON_LIFT = 1.0000000e-4;

// pool in rain, soft, in a studio, camera; pool, touched, camera; matte under a sky, camera; cloth in haze, camera; sea under a sun and an artist's sky, camera; matte, camera
const float PK_OWN_MIN = 0.125;

// pool in rain, soft, in a studio, camera; pool, touched, camera; matte under a sky, camera; cloth in haze, camera; sea under a sun and an artist's sky, camera; matte, camera
const float PK_RAY_EPS = 1.1920929e-7;

// pool in rain, soft, in a studio, camera; pool, touched, camera; matte under a sky, camera; cloth in haze, camera; sea under a sun and an artist's sky, camera; matte, camera
const float PK_SLOT_MIXED = 0.00196078431372549;

// pool in rain, soft, in a studio, camera; pool, touched, camera; matte under a sky, camera; cloth in haze, camera; sea under a sun and an artist's sky, camera
const float PK_SPREAD_TAPS[16] = float[16](-1.93816, -1.37138, -1.05089, -0.80786, -0.60258, -0.41854, -0.24681, -0.08159, 0.08159, 0.24681, 0.41854, 0.60258, 0.80786, 1.05089, 1.37138, 1.93816);

// card casting; card casting, all options; key casting; key casting, bounce, gobo; lamp casting; cloth; cloth, host quality; foil; cloth in haze, camera
const float SHADOW_START = 1.5;

// card casting; card casting, all options; key casting; key casting, bounce, gobo; lamp casting; cloth; cloth, host quality; foil; cloth in haze, camera
const float SHADOW_TOP = 0.0625;

// the field twill
const float TWILL_PI = 3.14159265;

// the field twill
const float TWILL_RATIO = 1.5000;

// the field twill
const float TWILL_THREAD = 0.00045;

// the field twill
const float TWILL_WEAVE = 0.0011;

// pool; pool, all options; pool under a sky; pool in rain, soft, in a studio, camera; pool, touched, camera
const float WATER_CAUSTIC_MAX = 8.0;

// pool in rain, soft, in a studio, camera
const float WATER_RAIN_VAR = 0.0008;

// pool in rain, soft, in a studio, camera; pool, touched, camera
const float WATER_RING_STEEP = 0.42;

// pool in rain, soft, in a studio, camera; pool, touched, camera
const float WATER_RING_WAVE = 0.13;

// pool in rain, soft, in a studio, camera; pool, touched, camera
const float WATER_RING_WIDTH = 0.15;

// pool; pool, all options; pool under a sky; pool in rain, soft, in a studio, camera; pool, touched, camera; the field water
const float WATER_RIPPLE_STEEP = 0.025;

// pool; pool, all options; pool under a sky; pool in rain, soft, in a studio, camera; pool, touched, camera; the field water
const float WATER_STEEP = 0.16;

// pool; pool, all options; pool under a sky; pool in rain, soft, in a studio, camera; pool, touched, camera; the field water
const float WATER_TAU = 6.28318531;

// every page
const int FROST_TAPS = 9;

// the field reaction diffusion
const int NN = 512;

// film
const int PK_FILM_TAPS = 41;

// foil; foil in a studio
const int PK_GRATING_ORDERS = 7;

// foil; foil in a studio
const int PK_GRATING_TAPS = 9;

// card casting; card casting, all options; key casting; key casting, bounce, gobo; lamp casting; cloth; cloth, host quality; foil; cloth in haze, camera
const int SHADOW_STEPS = 40;

// pool in rain, soft, in a studio, camera
const int WATER_RAIN_LAYERS = 2;

// pool; pool, all options; pool under a sky; pool in rain, soft, in a studio, camera; pool, touched, camera; the field water
const int WATER_RIPPLE = 6;

// pool; pool, all options; pool under a sky; pool in rain, soft, in a studio, camera; pool, touched, camera; the field water
const int WATER_SWELL = 7;

// the field halftone
const vec2 CORNER[6] = vec2[6](vec2(-1.0, -1.0), vec2(1.0, -1.0), vec2(1.0, 1.0), vec2(-1.0, -1.0), vec2(1.0, 1.0), vec2(-1.0, 1.0));

// matte under an artist's sky; sea under a sun and an artist's sky, camera
const vec3 PK_ART_TAPS[32] = vec3[32](
  vec3(0.125000, 0.000000, 0.992157),
  vec3(-0.216506, 0.000000, 0.976281),
  vec3(0.000000, 0.279508, 0.960143),
  vec3(0.000000, -0.330719, 0.943729),
  vec3(0.265165, 0.265165, 0.927025),
  vec3(-0.293151, -0.293151, 0.910014),
  vec3(-0.318689, 0.318689, 0.892679),
  vec3(0.342327, -0.342327, 0.875000),
  vec3(0.476157, 0.197231, 0.856957),
  vec3(-0.503387, -0.208510, 0.838525),
  vec3(-0.219209, 0.529218, 0.819680),
  vec3(0.229411, -0.553846, 0.800391),
  vec3(0.239177, 0.577425, 0.780625),
  vec3(-0.248560, -0.600077, 0.760345),
  vec3(-0.621905, 0.257602, 0.739510),
  vec3(0.642993, -0.266336, 0.718070),
  vec3(0.704273, 0.140089, 0.695971),
  vec3(-0.725300, -0.144271, 0.673146),
  vec3(-0.148336, 0.745735, 0.649519),
  vec3(0.152292, -0.765625, 0.625000),
  vec3(0.444673, 0.665500, 0.599479),
  vec3(-0.455390, -0.681539, 0.572822),
  vec3(-0.697208, 0.465860, 0.544862),
  vec3(0.712534, -0.476100, 0.515388),
  vec3(0.727536, 0.486124, 0.484123),
  vec3(-0.742235, -0.495946, 0.450694),
  vec3(-0.505577, 0.756649, 0.414578),
  vec3(0.515027, -0.770793, 0.375000),
  vec3(0.184112, 0.925596, 0.330719),
  vec3(-0.187315, -0.941694, 0.279508),
  vec3(-0.957522, 0.190463, 0.216506),
  vec3(0.973093, -0.193560, 0.125000)
);

// foil; film; foil in a studio
const vec3 PK_SPECTRUM_LUT[81] = vec3[81](
  vec3(1.1574649e-3, -9.8475523e-4, 6.8872669e-3),
  vec3(1.8877775e-3, -1.6087987e-3, 1.1265077e-2),
  vec3(3.5692309e-3, -3.0542761e-3, 2.1408988e-2),
  vec3(6.4040935e-3, -5.5030477e-3, 3.8663521e-2),
  vec3(1.1936832e-2, -1.0307721e-2, 7.2448201e-2),
  vec3(1.9224204e-2, -1.6697161e-2, 1.1766601e-1),
  vec3(3.5736814e-2, -3.1284075e-2, 2.2144268e-1),
  vec3(6.3100792e-2, -5.5724673e-2, 3.9642254e-1),
  vec3(1.0745181e-1, -9.5917366e-2, 6.8920583e-1),
  vec3(1.6673213e-1, -1.5129562e-1, 1.1089711e+0),
  vec3(2.1136904e-1, -1.9583289e-1, 1.4783217e+0),
  vec3(2.2950727e-1, -2.1936813e-1, 1.7306772e+0),
  vec3(2.2226694e-1, -2.2182690e-1, 1.8617227e+0),
  vec3(1.9338369e-1, -2.0737988e-1, 1.8978969e+0),
  vec3(1.4757696e-1, -1.8093702e-1, 1.8844737e+0),
  vec3(8.9461491e-2, -1.4637874e-1, 1.8518468e+0),
  vec3(1.7947158e-2, -9.9936627e-2, 1.7686598e+0),
  vec3(-6.1722320e-2, -4.1243769e-2, 1.6144403e+0),
  vec3(-1.4872269e-1, 3.4832824e-2, 1.3536336e+0),
  vec3(-2.3203312e-1, 1.1680331e-1, 1.0864565e+0),
  vec3(-3.0905712e-1, 2.0188537e-1, 8.3642936e-1),
  vec3(-3.7964824e-1, 2.8704646e-1, 6.2014514e-1),
  vec3(-4.4793546e-1, 3.7855259e-1, 4.5113969e-1),
  vec3(-5.2600050e-1, 4.8556992e-1, 3.2157451e-1),
  vec3(-6.1621803e-1, 6.1250532e-1, 2.2193754e-1),
  vec3(-7.2413766e-1, 7.7059531e-1, 1.4148271e-1),
  vec3(-8.2191211e-1, 9.4119340e-1, 6.5145485e-2),
  vec3(-8.9627635e-1, 1.1174259e+0, -4.3772748e-3),
  vec3(-9.2535490e-1, 1.2738940e+0, -5.8609970e-2),
  vec3(-8.9264542e-1, 1.3841993e+0, -9.5208675e-2),
  vec3(-8.0973631e-1, 1.4584597e+0, -1.2208873e-1),
  vec3(-6.8959528e-1, 1.4986970e+0, -1.4254402e-1),
  vec3(-5.3552240e-1, 1.5090830e+0, -1.5702020e-1),
  vec3(-3.4794581e-1, 1.4909652e+0, -1.6582485e-1),
  vec3(-1.2916370e-1, 1.4467725e+0, -1.6962625e-1),
  vec3(1.1926984e-1, 1.3799371e+0, -1.6945465e-1),
  vec3(3.9505294e-1, 1.2905642e+0, -1.6580260e-1),
  vec3(6.9270945e-1, 1.1784284e+0, -1.5900390e-1),
  vec3(1.0051473e+0, 1.0473720e+0, -1.4960665e-1),
  vec3(1.3220887e+0, 9.0076846e-1, -1.3798274e-1),
  vec3(1.6310951e+0, 7.4405950e-1, -1.2477206e-1),
  vec3(1.9156444e+0, 5.8292210e-1, -1.1061359e-1),
  vec3(2.1615160e+0, 4.2542818e-1, -9.6177839e-2),
  vec3(2.3555319e+0, 2.7945808e-1, -8.1921995e-2),
  vec3(2.4716773e+0, 1.5424171e-1, -6.8790145e-2),
  vec3(2.5166698e+0, 4.9883325e-2, -5.6826808e-2),
  vec3(2.4755292e+0, -2.8138530e-2, -4.6477497e-2),
  vec3(2.3625371e+0, -8.1853278e-2, -3.7546728e-2),
  vec3(2.1830614e+0, -1.1342122e-1, -2.9988497e-2),
  vec3(1.9414060e+0, -1.2610285e-1, -2.3576140e-2),
  vec3(1.6743011e+0, -1.2551154e-1, -1.8268682e-2),
  vec3(1.4224281e+0, -1.1814965e-1, -1.4088745e-2),
  vec3(1.1823902e+0, -1.0583152e-1, -1.0760709e-2),
  vec3(9.5671833e-1, -9.0446062e-2, -8.1096683e-3),
  vec3(7.5419497e-1, -7.4053757e-2, -6.0558673e-3),
  vec3(5.8325684e-1, -5.8895994e-2, -4.4793016e-3),
  vec3(4.4058543e-1, -4.5395304e-2, -3.2699832e-3),
  vec3(3.2421741e-1, -3.3842478e-2, -2.3514945e-3),
  vec3(2.3402727e-1, -2.4681503e-2, -1.6655957e-3),
  vec3(1.7043127e-1, -1.8121867e-2, -1.1944807e-3),
  vec3(1.2542468e-1, -1.3440387e-2, -8.6599850e-4),
  vec3(8.8288255e-2, -9.5268022e-3, -6.0132088e-4),
  vec3(6.0938403e-2, -6.6002896e-3, -4.1194746e-4),
  vec3(4.2531751e-2, -4.6167634e-3, -2.8624877e-4),
  vec3(3.0503497e-2, -3.3146513e-3, -2.0485195e-4),
  vec3(2.1780774e-2, -2.3667994e-3, -1.4627291e-4),
  vec3(1.5549194e-2, -1.6896470e-3, -1.0442362e-4),
  vec3(1.1035394e-2, -1.1991570e-3, -7.4110278e-5),
  vec3(7.7857524e-3, -8.4603578e-4, -5.2286705e-5),
  vec3(5.5028237e-3, -5.9796218e-4, -3.6955265e-5),
  vec3(3.8668481e-3, -4.2018932e-4, -2.5968586e-5),
  vec3(2.6852293e-3, -2.9178936e-4, -1.8033174e-5),
  vec3(1.8531132e-3, -2.0136783e-4, -1.2444934e-5),
  vec3(1.2782911e-3, -1.3890500e-4, -8.5846086e-6),
  vec3(8.9234987e-4, -9.6966862e-5, -5.9927452e-6),
  vec3(6.3059386e-4, -6.8523237e-5, -4.2348738e-6),
  vec3(4.4617479e-4, -4.8483384e-5, -2.9963753e-6),
  vec3(3.1529678e-4, -3.4261571e-5, -2.1174396e-6),
  vec3(2.2308745e-4, -2.4241710e-5, -1.4981865e-6),
  vec3(1.5764845e-4, -1.7130806e-5, -1.0587187e-6),
  vec3(1.1146935e-4, -1.2112771e-5, -7.4859406e-7)
);

// foil; film; foil in a studio
const vec3 PK_SPECTRUM_WHITE = vec3(8.2999054e-1, 1.0545065e+0, 1.1002654e+0);

// foil; film; foil in a studio
const vec3 PK_SPECTRUM_Y = vec3(0.2126, 0.7152, 0.0722);

// the field reaction diffusion
float B(vec2 x) {
  x -= 0.5;
  vec2 i = floor(x), f = fract(x);
  ivec2 q = ivec2(i);
  return mix(mix(T(q), T(q + ivec2(1, 0)), f.x), mix(T(q + ivec2(0, 1)), T(q + ivec2(1, 1)), f.x), f.y);
}

// the field reaction diffusion
float T(ivec2 p) { return texelFetch(uState, (p + NN) & (NN - 1), 0).y; }

// matte; matte, all options; card casting; card casting, all options; paper lit from behind; paper with a lamp behind; key casting; key casting, bounce, gobo; lamp casting; pool; pool, all options; cloth; cloth, host quality; foil; film; pool under a sky; pool in rain, soft, in a studio, camera; pool, touched, camera; sheen in a studio; foil in a studio; matte under an artist's sky; matte, export; matte, tiled export; matte under a sky, camera; cloth in haze, camera; matte under a glow and a hazy lamp; burning paper and its ember; sea under a sun and an artist's sky, camera; matte, camera; exported pictures
float _cut(float x) { return max(x, 0.0); }

// matte, linear
float _cut(float x) { return x < 0.0 ? 0.0 : x; }

// matte, all options; card casting, all options; pool, all options
float _screenArea(float r) {
  float a = 3.14159265 * r * r;
  if (r <= 0.5) return a;
  return a - 4.0 * (r * r * acos(0.5 / r) - 0.5 * sqrt(r * r - 0.25));
}

// matte, all options; card casting, all options; pool, all options
float _screenEdge(float r) {
  return r <= 0.5 ? 6.28318531 * r : 2.0 * r * (3.14159265 - 4.0 * acos(0.5 / r));
}

// every sheet
float _sheetDither() { return fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) - 0.5; }

// the field burn
float burnPast(vec2 q) { return (pkBurnD - pkBurnArrival(q, uRes)) / pkBurnBand; }

// cloth; cloth, host quality
float denim_1_h(vec2 uv) { return sheetDecode(texture(uSheet, uv)).x; }

// sea under a sun and an artist's sky, camera
float expSeaHash(float p) { p = fract(p * 0.1031); p *= p + 33.33; p *= p + p; return fract(p); }

// every page; the field sheet; the field twill; the field weave, fine; the field weave, wool; the field wood; the field brushed; the field plaster; the field page edges; the field water; the field burn; the field a page's own shape
float fbm(vec2 p, int octaves) {
  float s = 0.0, a = 0.5, n = 0.0;
  mat2 r = mat2(0.8, -0.6, 0.6, 0.8);
  for (int i = 0; i < 8; i++) { if (i >= octaves) break; s += a * snoise(p); n += a; p = r * p * 2.02 + 7.3; a *= 0.5; }
  return s / n;
}

// the field burn
float fieldParam(vec2 uv, vec2 q) { return clamp(burnPast(q), 0.0, 1.0); }

// cloth; cloth, host quality
float glass_3_cov(vec2 uv) { return clamp(sheetDecode(texture(uSheet, uv)).y, 0.0, 1.0); }

// key casting, bounce, gobo
float gobo_key_0(Surf s) { return pkGobo(s.q, normalize(u_key_0_dir), u_key_0_goboPattern, u_key_0_goboHeight, u_key_0_goboScale, u_key_0_goboSoft, u_key_0_goboSway, u_key_0_goboOrigin, u_key_0_goboPanes, u_key_0_goboAspect, u_key_0_goboTilt, u_key_0_goboFrame); }

// every page; the field sheet; the field twill; the field weave, fine; the field weave, wool; the field wood; the field brushed; the field plaster; the field page edges; the field water; the field burn; the field a page's own shape
float hash11(float p) { p = fract(p * 0.1031); p *= p + 33.33; p *= p + p; return fract(p); }

// every page; the field sheet; the field twill; the field weave, fine; the field weave, wool; the field wood; the field brushed; the field plaster; the field page edges; the field water; the field burn; the field a page's own shape
float hash21(vec2 p) { vec3 p3 = fract(vec3(p.xyx) * 0.1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }

// pool in rain, soft, in a studio, camera; pool, touched, camera; matte under a sky, camera; cloth in haze, camera; sea under a sun and an artist's sky, camera; matte, camera
float heightAt(vec2 uv) { return sheetDecode(pkSheetRead(uSheet, uv)).x; }

// matte, tiled export
float heightAt(vec2 uv) { return sheetDecode(texture(uSheet, fract(uv))).x; }

// matte; matte, all options; card casting; card casting, all options; paper lit from behind; paper with a lamp behind; key casting; key casting, bounce, gobo; lamp casting; pool; pool, all options; cloth; cloth, host quality; foil; film; pool under a sky; sheen in a studio; foil in a studio; matte under an artist's sky; matte, linear; matte, export; matte under a glow and a hazy lamp; burning paper and its ember; exported pictures
float heightAt(vec2 uv) { return sheetDecode(texture(uSheet, uv)).x; }

// pool in rain, soft, in a studio, camera; pool, touched, camera; matte under a sky, camera; cloth in haze, camera; sea under a sun and an artist's sky, camera; matte, camera
float inkAt(vec2 uv) { return clamp(sheetDecode(pkSheetRead(uSheet, uv)).z, 0.0, 1.0) * uInkOn; }

// matte; matte, all options; card casting; card casting, all options; paper lit from behind; paper with a lamp behind; key casting; key casting, bounce, gobo; lamp casting; pool; pool, all options; cloth; cloth, host quality; foil; film; pool under a sky; sheen in a studio; foil in a studio; matte under an artist's sky; matte, linear; matte, export; matte, tiled export; matte under a glow and a hazy lamp; burning paper and its ember; exported pictures
float inkAt(vec2 uv) { return clamp(sheetDecode(texture(uSheet, uv)).z, 0.0, 1.0) * uInkOn; }

// the sheet under a camera
float m_dh(vec2 uv) { return sheetDecode(textureLod(uSheet, uv, 0.0)).x; }

// paper with a lamp behind; burning paper and its ember
float paper_0_scorch(float p) { return 0.5 * smoothstep(0.0, 0.3, p) + 0.5 * smoothstep(0.3, 1.0, p); }

// paper lit from behind; paper with a lamp behind; cloth; cloth, host quality; cloth in haze, camera; burning paper and its ember
float paper_0_strands(vec2 q) {
  float side = min(uSheetSize.x, uSheetSize.y);
  float h = 0.0;
  for (int i = 0; i < 3; i++) {
    float a = hash11(uSeed * 0.71 + float(i) * 3.17) * 3.14159;
    vec2 p = mat2(cos(a), sin(a), -sin(a), cos(a)) * q * side;
    h += snoise(p * vec2(0.035, 0.21) + float(i) * 17.3 + uSeed * 0.13);
  }
  return h / 3.0 * 0.85 + snoise(q * side * 0.45 + 41.0) * 0.15;
}

// cloth in haze, camera
float paper_0_strandsDrawn(vec2 q, vec4 w) {
  float side = min(uSheetSize.x, uSheetSize.y);
  float h = 0.0;
  for (int i = 0; i < 3; i++) {
    float a = hash11(uSeed * 0.71 + float(i) * 3.17) * 3.14159;
    vec2 p = mat2(cos(a), sin(a), -sin(a), cos(a)) * q * side;
    h += w[i] * snoise(p * vec2(0.035, 0.21) + float(i) * 17.3 + uSeed * 0.13);
  }
  return h / 3.0 * 0.85 + w.w * snoise(q * side * 0.45 + 41.0) * 0.15;
}

// paper lit from behind; paper with a lamp behind; burning paper and its ember
float paper_0_thick(float h) { return exp(-3.0 * max(h, 0.0) / 0.0625); }

// card casting; card casting, all options
float paper_1_strands(vec2 q) {
  float side = min(uSheetSize.x, uSheetSize.y);
  float h = 0.0;
  for (int i = 0; i < 3; i++) {
    float a = hash11(uSeed * 0.71 + float(i) * 3.17) * 3.14159;
    vec2 p = mat2(cos(a), sin(a), -sin(a), cos(a)) * q * side;
    h += snoise(p * vec2(0.035, 0.21) + float(i) * 17.3 + uSeed * 0.13);
  }
  return h / 3.0 * 0.85 + snoise(q * side * 0.45 + 41.0) * 0.15;
}

// every page; every field; every sheet
float paramDecode(vec4 e) { return e.z; }

// cloth in haze, camera; matte under a glow and a hazy lamp
float pkAirKeep(float dist) { return exp(-uAir.x * dist * uAir.y); }

// burning paper and its ember; the field burn
float pkBurnArrival(vec2 q, vec2 res) {
  float a = pkBurnCoarse(q, res);
  if (pkBurnTear <= 0.0) return a;
  vec2 off = pkBurnOff();
  float fine = 0.0;
  fine += 0.0220 * (1.0 - 2.0 * abs(snoise(q * 13.0 + off * 0.53)));
  fine += 0.0110 * (1.0 - 2.0 * abs(snoise(q * 29.0 + off * 0.82)));
  fine += 0.0055 * (1.0 - 2.0 * abs(snoise(q * 61.0 + off * 1.11)));
  fine += 0.0028 * (1.0 - 2.0 * abs(snoise(q * 127.0 + off * 1.40)));
  return a + pkBurnTear * fine;
}

// burning paper and its ember; the field burn
float pkBurnCoarse(vec2 q, vec2 res) {
  vec2 sc = res / min(res.x, res.y);
  float d = pkBurnFrom.x < 0.5 ? q.y + 0.5 * sc.y : length(q - vec2((pkBurnFrom.y - 0.5) * sc.x, (0.5 - pkBurnFrom.z) * sc.y));
  vec2 off = pkBurnOff();
  float n = 0.65 * snoise(q * 2.50 + off) + 0.35 * snoise(q * 7.00 - off);
  float a = d + pkBurnRag * 0.0800 * n;
  if (pkBurnTear <= 0.0) return a;
  vec2 w = q + 0.06 * vec2(snoise(q * 3.1 + off.yx), snoise(q * 3.1 - off.yx + 7.0));
  return a + pkBurnTear * 0.2600 * (0.72 * snoise(w * 1.7 + off * 0.37) + 0.28 * snoise(w * 4.6 - off * 0.61));
}

// pool in rain, soft, in a studio, camera; pool, touched, camera; matte under a sky, camera; cloth in haze, camera; sea under a sun and an artist's sky, camera; matte, camera
float pkDrawn(float period, vec2 foot, vec2 along) {
  float span = length(foot * along);
  if (span <= 0.0) return 1.0;
  float lo = PK_DRAWN_LO;
  float u = clamp((period / span - lo) / (PK_DRAWN_HI - lo), 0.0, 1.0);
  return u * u * (3.0 - 2.0 * u);
}

// pool in rain, soft, in a studio, camera; pool, touched, camera; matte under a sky, camera; cloth in haze, camera; sea under a sun and an artist's sky, camera; matte, camera
float pkDrawnOn(float period, mat2 foot, vec2 dir) {
  vec2 len = vec2(length(foot[0]), length(foot[1]));
  vec2 along = vec2(dot(dir, foot[0]), dot(dir, foot[1])) / max(len, vec2(1e-20));
  return pkDrawn(period, len, along);
}

// pool in rain, soft, in a studio, camera; pool, touched, camera; matte under a sky, camera; cloth in haze, camera; sea under a sun and an artist's sky, camera; matte, camera
float pkDrawnRound(float period, mat2 foot) {
  float a = dot(foot[0], foot[0]) + dot(foot[1], foot[1]);
  float d = determinant(foot);
  float span = sqrt(0.5 * (a + sqrt(max(a * a - 4.0 * d * d, 0.0))));
  return pkDrawn(period, vec2(span, 0.0), vec2(1.0, 0.0));
}

// every page
float pkF0(float ior) { float r = (ior - 1.0) / (ior + 1.0); return r * r; }

// key casting, bounce, gobo
float pkGobo(vec2 q, vec3 l, float pattern, float height, float scale, float soft, float sway, vec2 origin, vec2 panes, float aspect, vec2 tilt, float frame) {
  vec2 p = q + height * l.xy / max(l.z, GOBO_MIN_Z) - origin;
  float w = soft * height;
  if (pattern < 0.5) {
    vec2 jit = (hash22(vec2(uSeed * 0.37, 1.3)) - 0.5) * 2.0 * 0.50 * scale;
    vec2 v = p - jit;
    v = vec2(tilt.x * v.x + tilt.y * v.y, tilt.x * v.y - tilt.y * v.x);
    vec2 c = v / scale;
    return pkGoboAxis(c.x, w / scale, panes.x, 1.0, frame) * pkGoboAxis(c.y, w / scale, panes.y, aspect, frame);
  }
  vec2 drift = sway * 0.25 * scale * vec2(sin(uTime * 0.90 + 6.2832 * hash11(uSeed * 0.71 + 0.3)), sin(uTime * 0.63 + 6.2832 * hash11(uSeed * 0.53 + 0.9)));
  float v = fbm((p + drift) / scale + uSeed * vec2(0.31, 0.17), 4);
  float k = 0.02 + 0.5 * w * 1.50 / scale;
  return smoothstep(0.10 - k, 0.10 + k, v);
}

// key casting, bounce, gobo
float pkGoboAxis(float c, float w, float n, float cell, float frame) {
  float off = 0.5 - 0.5 * mod(n, 2.0);
  float d = min(cell * abs(fract(c / cell + off) - 0.5) - 0.0600, (0.5 * n * cell - abs(c)) - 0.5 * frame);
  return clamp(0.5 + d / max(w, 1e-4), 0.0, 1.0);
}

// cloth in haze, camera
float pkHazeKeep(float dist) {
  return pkAirKeep(dist);
}

// the sheet under a camera
float pkOwn(vec2 uv) {
  int s = int(sheetDecode(textureLod(uSheet, uv, 0.0)).w + 0.5);
  bool listed = s >= 1 && s < uSlots;
  return (uSlot == 0 ? !listed : s == uSlot) ? 1.0 : 0.0;
}

// pool under a sky; pool in rain, soft, in a studio, camera; pool, touched, camera; sheen in a studio; foil in a studio; matte under an artist's sky; matte under a sky, camera; cloth in haze, camera; sea under a sun and an artist's sky, camera
float pkPdf(float x) { return 0.39894228 * exp(-0.5 * x * x); }

// pool under a sky; pool in rain, soft, in a studio, camera; pool, touched, camera; sheen in a studio; foil in a studio; matte under an artist's sky; matte under a sky, camera; cloth in haze, camera; sea under a sun and an artist's sky, camera
float pkPhi(float x) { return pkPhi(vec4(x)).x; }

// every page
float pkSchlick(float f0, float c) {
  float k = 1.0 - clamp(c, 0.0, 1.0);
  float k2 = k * k;
  return f0 + (1.0 - f0) * k2 * k2 * k;
}

// sea under a sun and an artist's sky, camera
float pkSeaCell(vec2 P, float size, float t, float q, float rate) {
  vec2 c = floor(P / size) + (uSeed - 1.0) * 37.0;
  float life = t * rate + hash21(c + size * 13.1);
  float u = hash21(c * 1.37 + floor(life) * 17.3 + size * 3.7);
  return u < q ? 1.5708 * sin(3.14159 * fract(life)) / q : 0.0;
}

// sea under a sun and an artist's sky, camera
float pkSeaFoot = 1.0;

// sea under a sun and an artist's sky, camera
float pkSeaGlint(MatOut m, vec3 n, vec3 l, vec3 view, float lightSpec) {
  vec3 hv = normalize(l + view);
  vec2 g = -n.xy / max(n.z, 1e-3);
  vec2 sh = -hv.xy / max(hv.z, 1e-3);
  vec2 dz = sh - g;
  vec2 v = max(pkSlopeSpread, 0.0) + vec2(1.5e-4);
  float pdf = exp(-0.5 * (dz.x * dz.x / v.x + dz.y * dz.y / v.y)) / (6.2831853 * sqrt(v.x * v.y));
  vec2 vm = pkSeaVTot + vec2(1.5e-4);
  vec2 gm = vec2(0.0);
  float hz = max(hv.z, 1e-3);
  float cvz = max(view.z, 0.01);
  float F = 0.02 + 0.98 * pow(1.0 - clamp(dot(view, hv), 0.0, 1.0), 5.0);
  float glint = F * pdf / (4.0 * hz * hz * hz * hz * cvz) * pkSeaMask(view, cvz, vm, gm) * pkSeaMask(l, max(l.z, 0.01), vm, gm);
  if (m.glitD > 0.0) {
    float q = clamp(pkSeaFoot * pkSeaFoot / 0.006 * m.glitD, 0.035 * m.glitD, 1.0);
    glint *= pkSeaSparkle(pkSeaP - uSeaWind * (m.glitDrift * uTime), pkSeaFoot, uTime, q, m.glitRate);
  }
  return lightSpec * m.spec * 3.14159265 * glint / max(l.z, 0.2) * m.glint;
}

// sea under a sun and an artist's sky, camera
float pkSeaGlint(MatOut m, vec3 n, vec3 l, vec3 view, float lightSpec);

// sea under a sun and an artist's sky, camera
float pkSeaMask(vec3 d, float c, vec2 v, vec2 g) {
  float q = dot(d.xy, d.xy);
  float var = q > 1e-12 ? (v.x * d.x * d.x + v.y * d.y * d.y) / q : 0.5 * (v.x + v.y);
  float cot = c / sqrt(max(1.0 - c * c, 1e-6));
  float q2 = dot(d.xy, d.xy);
  float mu = q2 > 1e-12 ? dot(g, d.xy) / sqrt(q2) : 0.0;
  float k = cot - mu;
  if (k <= 0.0) return 0.0;
  float a = k / sqrt(2.0 * var);
  if (a >= 1.6) return 1.0;
  float lam = (1.0 - 1.259 * a + 0.396 * a * a) / (3.535 * a + 2.181 * a * a);
  return 1.0 / (1.0 + lam);
}

// sea under a sun and an artist's sky, camera
float pkSeaSparkle(vec2 P, float f, float t, float q, float rate) {
  float lev = log2(max(f, 1e-4) * 1.5);
  float l0 = floor(lev);
  return mix(pkSeaCell(P, exp2(l0), t, q, rate), pkSeaCell(P + 0.5 * exp2(l0), exp2(l0 + 1.0), t, q, rate), lev - l0);
}

// pool in rain, soft, in a studio, camera; pool, touched, camera; matte under a sky, camera; cloth in haze, camera; sea under a sun and an artist's sky, camera; matte, camera
float pkSheetLod(vec2 size) { return log2(max(max(length(pkSheetGx * size), length(pkSheetGy * size)), 1e-8)); }

// pool in rain, soft, in a studio, camera; pool, touched, camera; foil in a studio
float pkStudioCover(vec3 p, vec3 r0, vec3 g1, vec3 g2, vec3 c, vec2 hs) {
  if (hs.x < 0.0) return 0.0;
  vec3 d = normalize(c);
  float den = dot(r0, d);
  if (den <= 1e-6) return 0.0;
  float t = dot(c - p, d) / den;
  if (t <= 0.0) return 0.0;
  vec3 ew, eh;
  pkStudioAxes(d, ew, eh);
  vec3 x = p + t * r0 - c;
  vec3 j1 = t * (g1 - r0 * (dot(d, g1) / den));
  vec3 j2 = t * (g2 - r0 * (dot(d, g2) / den));
  vec2 a = vec2(dot(j1, ew), dot(j1, eh));
  vec2 b = vec2(dot(j2, ew), dot(j2, eh));
  vec2 sd = sqrt(a * a + b * b + 0.050000 * u_studio_0_edge * u_studio_0_edge);
  vec2 x0 = vec2(dot(x, ew), dot(x, eh));
  vec4 f = pkPhi(vec4((hs - x0) / sd, (-hs - x0) / sd));
  return (f.x - f.z) * (f.y - f.w);
}

// sheen in a studio
float pkStudioCover(vec3 p, vec3 r0, vec3 g1, vec3 g2, vec3 c, vec2 hs) {
  if (hs.x < 0.0) return 0.0;
  vec3 d = normalize(c);
  float den = dot(r0, d);
  if (den <= 1e-6) return 0.0;
  float t = dot(c - p, d) / den;
  if (t <= 0.0) return 0.0;
  vec3 ew, eh;
  pkStudioAxes(d, ew, eh);
  vec3 x = p + t * r0 - c;
  vec3 j1 = t * (g1 - r0 * (dot(d, g1) / den));
  vec3 j2 = t * (g2 - r0 * (dot(d, g2) / den));
  vec2 a = vec2(dot(j1, ew), dot(j1, eh));
  vec2 b = vec2(dot(j2, ew), dot(j2, eh));
  vec2 sd = sqrt(a * a + b * b + 0.050000 * u_studio_1_edge * u_studio_1_edge);
  vec2 x0 = vec2(dot(x, ew), dot(x, eh));
  vec4 f = pkPhi(vec4((hs - x0) / sd, (-hs - x0) / sd));
  return (f.x - f.z) * (f.y - f.w);
}

// pool in rain, soft, in a studio, camera; pool, touched, camera; foil in a studio
float pkStudioPanel(vec3 p, vec3 w, vec3 c, vec2 hs) {
  if (hs.x < 0.0) return 0.0;
  vec3 d = normalize(c);
  float den = dot(w, d);
  if (den <= 1e-6) return 0.0;
  float t = dot(c - p, d) / den;
  if (t <= 0.0) return 0.0;
  vec3 ew, eh;
  pkStudioAxes(d, ew, eh);
  vec3 x = p + t * w - c;
  float e = 0.5 * u_studio_0_edge;
  return (1.0 - smoothstep(hs.x - e, hs.x + e, abs(dot(x, ew)))) * (1.0 - smoothstep(hs.y - e, hs.y + e, abs(dot(x, eh))));
}

// sheen in a studio
float pkStudioPanel(vec3 p, vec3 w, vec3 c, vec2 hs) {
  if (hs.x < 0.0) return 0.0;
  vec3 d = normalize(c);
  float den = dot(w, d);
  if (den <= 1e-6) return 0.0;
  float t = dot(c - p, d) / den;
  if (t <= 0.0) return 0.0;
  vec3 ew, eh;
  pkStudioAxes(d, ew, eh);
  vec3 x = p + t * w - c;
  float e = 0.5 * u_studio_1_edge;
  return (1.0 - smoothstep(hs.x - e, hs.x + e, abs(dot(x, ew)))) * (1.0 - smoothstep(hs.y - e, hs.y + e, abs(dot(x, eh))));
}

// matte, tiled export; the field sheet; the field twill; the field weave, fine; the field weave, wool; the field wood; the field brushed; the field plaster; the field page edges; the field water; the field burn; the field a page's own shape
float pkTileFbm(vec2 p, vec2 period, int octaves) { return pkTileFbm(p, period, octaves, vec2(0.0)); }

// matte, tiled export; the field sheet; the field twill; the field weave, fine; the field weave, wool; the field wood; the field brushed; the field plaster; the field page edges; the field water; the field burn; the field a page's own shape
float pkTileFbm(vec2 p, vec2 period, int octaves, vec2 seed) {
  float s = 0.0, a = 0.5, n = 0.0;
  for (int i = 0; i < 8; i++) {
    if (i >= octaves) break;
    s += a * pkTileNoise(p + vec2(0.37, 0.71) * float(i), period, seed);
    n += a; p *= 2.0; period *= 2.0; a *= 0.5;
  }
  return s / n;
}

// matte, tiled export; the field sheet; the field twill; the field weave, fine; the field weave, wool; the field wood; the field brushed; the field plaster; the field page edges; the field water; the field burn; the field a page's own shape
float pkTileNoise(vec2 p, vec2 period) { return pkTileNoise(p, period, vec2(0.0)); }

// matte, tiled export; the field sheet; the field twill; the field weave, fine; the field weave, wool; the field wood; the field brushed; the field plaster; the field page edges; the field water; the field burn; the field a page's own shape
float pkTileNoise(vec2 p, vec2 period, vec2 seed) {
  vec2 i = floor(p);
  vec2 f = p - i;
  vec2 u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  float a = dot(_pkTileGrad(i, period, seed), f);
  float b = dot(_pkTileGrad(i + vec2(1.0, 0.0), period, seed), f - vec2(1.0, 0.0));
  float c = dot(_pkTileGrad(i + vec2(0.0, 1.0), period, seed), f - vec2(0.0, 1.0));
  float d = dot(_pkTileGrad(i + vec2(1.0, 1.0), period, seed), f - vec2(1.0, 1.0));
  return 1.4 * mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
}

// matte, tiled export; the field sheet; the field twill; the field weave, fine; the field weave, wool; the field wood; the field brushed; the field plaster; the field page edges; the field water; the field burn; the field a page's own shape
float pkWrap(float k, float n) { return floor(mod(k + 0.5, n)); }

// film
float pk_filmF0(float a, float b) { float r = (a - b) / (a + b); return r * r; }

// matte, all options; card casting, all options; pool, all options
float screenArea(float l) {
  float g = screenLuma(uScreenGround);
  return l >= g ? (l - g) / max(1.0 - g, 1e-4) : (g - l) / max(g, 1e-4);
}

// matte, all options; card casting, all options; pool, all options
float screenLuma(vec3 c) {
  return dot(srgbEncode(_shoulder(max(c, 0.0))), vec3(0.2126, 0.7152, 0.0722));
}

// cloth in haze, camera
float shadowHeight(vec2 uv) {
  return sheetDecode(pkSheetLevel0(uSheet, uv)).x;
}

// card casting; card casting, all options; key casting; key casting, bounce, gobo; lamp casting; cloth; cloth, host quality; foil
float shadowHeight(vec2 uv) {
  return sheetDecode(texture(uSheet, uv)).x;
}

// card casting; card casting, all options; key casting; key casting, bounce, gobo; lamp casting; cloth; foil; cloth in haze, camera
float shadowMarch(Surf s, vec4 ray, float soft) {
  vec3 l = ray.xyz;
  float across = length(l.xy);
  if (across < 1e-5 || l.z <= 0.0) return 1.0;
  float rise = l.z / across;
  vec2 way = l.xy / across;
  float side = min(uSheetSize.x, uSheetSize.y);
  float start = SHADOW_START / side;
  float run = min((SHADOW_TOP - s.height) / rise, ray.w);
  if (run <= start) return 1.0;
  float v = 1.0;
  for (int k = 0; k < SHADOW_STEPS; k++) {
    float t = start + (run - start) * float(k) / float(SHADOW_STEPS - 1);
    vec2 uv = (s.q + way * t) * side / uSheetSize + 0.5;
    if (any(lessThan(uv, vec2(0.0))) || any(greaterThan(uv, vec2(1.0)))) break;
    float h = shadowHeight(uv);
    float clear = s.height + t * rise - h;
    v = min(v, clamp(0.5 + clear / max(soft * (h - s.height) * rise, 1e-7), 0.0, 1.0));
  }
  return v;
}

// cloth, host quality
float shadowMarch(Surf s, vec4 ray, float soft) {
  vec3 l = ray.xyz;
  float across = length(l.xy);
  if (across < 1e-5 || l.z <= 0.0) return 1.0;
  float rise = l.z / across;
  vec2 way = l.xy / across;
  float side = min(uSheetSize.x, uSheetSize.y);
  float start = SHADOW_START / side;
  float run = min((SHADOW_TOP - s.height) / rise, ray.w);
  if (run <= start) return 1.0;
  float v = 1.0;
  int steps = pkQualityCount(SHADOW_STEPS, SHADOW_STEPS / 4);
  for (int k = 0; k < SHADOW_STEPS; k++) {
    if (k >= steps) break;
    float t = start + (run - start) * float(k) / float(steps - 1);
    vec2 uv = (s.q + way * t) * side / uSheetSize + 0.5;
    if (any(lessThan(uv, vec2(0.0))) || any(greaterThan(uv, vec2(1.0)))) break;
    float h = shadowHeight(uv);
    float clear = s.height + t * rise - h;
    v = min(v, clamp(0.5 + clear / max(soft * (h - s.height) * rise, 1e-7), 0.0, 1.0));
  }
  return v;
}

// sheen in a studio
float sheen_0_h(vec2 uv) { return sheetDecode(texture(uSheet, uv)).x; }

// cloth; cloth, host quality
float sheen_2_h(vec2 uv) { return sheetDecode(texture(uSheet, uv)).x; }

// every page; the field sheet; the field twill; the field weave, fine; the field weave, wool; the field wood; the field brushed; the field plaster; the field page edges; the field water; the field burn; the field a page's own shape
float snoise(vec2 v) {
  const vec4 C = vec4(0.211324865405187, 0.366025403784439, -0.577350269189626, 0.024390243902439);
  vec2 i = floor(v + dot(v, C.yy));
  vec2 x0 = v - i + dot(i, C.xx);
  vec2 i1 = (x0.x > x0.y) ? vec2(1.0, 0.0) : vec2(0.0, 1.0);
  vec4 x12 = x0.xyxy + C.xxzz;
  x12.xy -= i1;
  i = _mod289(i);
  vec3 p = _permute(_permute(i.y + vec3(0.0, i1.y, 1.0)) + i.x + vec3(0.0, i1.x, 1.0));
  vec3 m = max(0.5 - vec3(dot(x0, x0), dot(x12.xy, x12.xy), dot(x12.zw, x12.zw)), 0.0);
  m = m * m; m = m * m;
  vec3 x = 2.0 * fract(p * C.www) - 1.0;
  vec3 h = abs(x) - 0.5;
  vec3 ox = floor(x + 0.5);
  vec3 a0 = x - ox;
  m *= 1.79284291400159 - 0.85373472095314 * (a0 * a0 + h * h);
  vec3 g;
  g.x = a0.x * x0.x + h.x * x0.y;
  g.yz = a0.yz * x12.xz + h.yz * x12.yw;
  return 130.0 * dot(m, g);
}

// sea under a sun and an artist's sky, camera
float specLobe(MatOut m, vec3 n, vec3 l, vec3 view, float lightSpec) {
  if (m.glint > 0.0) return pkSeaGlint(m, n, l, view, lightSpec);
  vec3 hv = normalize(l + view);
  float k = m.spec * lightSpec;
  if (m.aniso <= 0.0) return k * pow(max(dot(n, hv), 0.0), mix(8.0, 128.0, 1.0 - m.rough)) * step(0.0, dot(n, l));
  vec3 g = vec3(m.tdir, 0.0);
  vec3 t = normalize(g - n * dot(g, n) + 1e-6);
  vec3 b = cross(n, t);
  float hn = max(dot(hv, n), 1e-3);
  float ax = max(m.rough * (1.0 + m.aniso), 0.02);
  float ay = max(m.rough * (1.0 - 0.9 * m.aniso), 0.02);
  float ht = dot(hv, t) / ax;
  float hb = dot(hv, b) / ay;
  return k * exp(-(ht * ht + hb * hb) / (hn * hn)) * step(0.0, dot(n, l));
}

// matte, all options; card casting, all options; pool, all options
float specLobe(MatOut m, vec3 n, vec3 l, vec3 view, float lightSpec) {
  vec3 hv = normalize(l + view);
  float k = m.spec * lightSpec;
  if (m.aniso <= 0.0) return k * pow(max(dot(n, hv), 0.0), mix(8.0, 128.0, 1.0 - m.rough)) * step(0.0, dot(n, l));
  vec3 g = vec3(m.tdir, 0.0);
  g = uTilt * g;
  vec3 t = normalize(g - n * dot(g, n) + 1e-6);
  vec3 b = cross(n, t);
  float hn = max(dot(hv, n), 1e-3);
  float ax = max(m.rough * (1.0 + m.aniso), 0.02);
  float ay = max(m.rough * (1.0 - 0.9 * m.aniso), 0.02);
  float ht = dot(hv, t) / ax;
  float hb = dot(hv, b) / ay;
  return k * exp(-(ht * ht + hb * hb) / (hn * hn)) * step(0.0, dot(n, l));
}

// matte; card casting; paper lit from behind; paper with a lamp behind; key casting; key casting, bounce, gobo; lamp casting; pool; cloth; cloth, host quality; foil; film; pool under a sky; pool in rain, soft, in a studio, camera; pool, touched, camera; sheen in a studio; foil in a studio; matte under an artist's sky; matte, linear; matte, export; matte, tiled export; matte under a sky, camera; cloth in haze, camera; matte under a glow and a hazy lamp; burning paper and its ember; matte, camera; exported pictures
float specLobe(MatOut m, vec3 n, vec3 l, vec3 view, float lightSpec) {
  vec3 hv = normalize(l + view);
  float k = m.spec * lightSpec;
  if (m.aniso <= 0.0) return k * pow(max(dot(n, hv), 0.0), mix(8.0, 128.0, 1.0 - m.rough)) * step(0.0, dot(n, l));
  vec3 g = vec3(m.tdir, 0.0);
  vec3 t = normalize(g - n * dot(g, n) + 1e-6);
  vec3 b = cross(n, t);
  float hn = max(dot(hv, n), 1e-3);
  float ax = max(m.rough * (1.0 + m.aniso), 0.02);
  float ay = max(m.rough * (1.0 - 0.9 * m.aniso), 0.02);
  float ht = dot(hv, t) / ax;
  float hb = dot(hv, b) / ay;
  return k * exp(-(ht * ht + hb * hb) / (hn * hn)) * step(0.0, dot(n, l));
}

// the field twill
float twillHeight(vec2 q, float wales, float angle, float side, float detail) {
  vec2 r = twillRelief(q, wales, angle, side, detail);
  return r.x + r.y;
}

// the field twill
float twillYarn(float t) { return sqrt(max(1.0 - (2.0 * t - 1.0) * (2.0 * t - 1.0), 0.0)); }

// pool; pool, all options; pool under a sky; pool in rain, soft, in a studio, camera; pool, touched, camera
float waterBed(vec2 x) {
  float r = uWaterHasRise > 0.5 ? texture(uWaterRiseMap, waterFloorUv(x)).r : 0.0;
  return max(uWaterFloor - uWaterRise * r, 0.0);
}

// pool; pool, all options; pool under a sky; pool in rain, soft, in a studio, camera; pool, touched, camera
float waterCaustic(vec2 x, float t, vec3 l, float ior, float bed, float px) {
  vec3 r0 = refract(-normalize(l), vec3(0.0, 0.0, 1.0), 1.0 / ior);
  vec2 lean = r0.xy / max(-r0.z, 1e-3) * bed;
  float c = bed * (1.0 - 1.0 / ior);
  float e = 0.5 * px;
  return 0.25 * (waterCausticAt(x + vec2(-e, -e), t, lean, c) + waterCausticAt(x + vec2(e, -e), t, lean, c) +
                 waterCausticAt(x + vec2(-e, e), t, lean, c) + waterCausticAt(x + vec2(e, e), t, lean, c));
}

// pool; pool, all options; pool under a sky; pool in rain, soft, in a studio, camera; pool, touched, camera
float waterCausticAt(vec2 x, float t, vec2 lean, float c) {
  vec2 s0 = x - lean;
  vec2 s = s0 - c * waterAt(s0, t).g;
  vec3 H = waterAt(s, t).hess;
  float det = waterDet(H, c);
  return 1.0 / max(abs(det), 1.0 / WATER_CAUSTIC_MAX);
}

// pool in rain, soft, in a studio, camera
float waterCellHash(vec2 c, float s) { return waterHash(waterHash(c.x * 1.37 + s) * 191.7 + c.y * 2.11 + s * 0.53); }

// pool; pool, all options; pool under a sky; pool in rain, soft, in a studio, camera; pool, touched, camera
float waterDet(vec3 H, float c) { return (1.0 + c * H.x) * (1.0 + c * H.y) - c * c * H.z * H.z; }

// pool; pool, all options; pool under a sky; pool in rain, soft, in a studio, camera; pool, touched, camera; the field water
float waterHash(float p) { p = fract(p * 0.1031); p *= p + 33.33; p *= p + p; return fract(p); }

// pool; pool, all options; pool under a sky; pool in rain, soft, in a studio, camera; pool, touched, camera
float waterLayerDepth() {
  return max(uWaterFloor - waterLayerRise(), 0.0);
}

// pool; pool, all options; pool under a sky; pool in rain, soft, in a studio, camera; pool, touched, camera
float waterLayerRise() { return max(uWaterLayerRise, 0.0); }

// the field weave, wool
float weaveWarpSlot(float id) {
  float k = pkWrap(id, 64.0);
  if (k < 40.0) return 0.0;
  return 1.0;
}

// the field weave, wool
float weaveWeftSlot(float id) {
  float k = pkWrap(id, 64.0);
  if (k < 40.0) return 0.0;
  return 1.0;
}

// the field wood
float woodClimb(float y, float k) {
  float total = 0.0, sum = 0.0;
  for (int n = 1; n <= 8; n++) { float h = hash11(k + 0.71 + float(n) * 0.137); total += h * h; }
  for (int n = 1; n <= 8; n++) {
    float fn = float(n);
    float h = hash11(k + 0.71 + fn * 0.137);
    float a = 0.8 * h * h / total;
    sum += a * sin(6.2831853 * (fn * y + hash11(k + 0.79 + fn * 0.211))) / (6.2831853 * fn);
  }
  return y + sum;
}

// the field wood
float woodLineCover(float x, float c, float lw, float px) {
  return max(0.0, min(x + 0.5 * px, c + 0.5 * lw) - max(x - 0.5 * px, c - 0.5 * lw)) / px;
}

// the field wood
float woodPithWander(float y, float k) {
  float w1 = hash11(k + 0.31), w2 = hash11(k + 0.37);
  return 0.012 * (w1 * sin(6.2831853 * (y + hash11(k + 0.41))) + w2 * sin(6.2831853 * (2.0 * y + hash11(k + 0.43)))) / (w1 + w2);
}

// the field halftone
in float vR;

// the field halftone
in vec2 vLocal;

// every page; the field sheet; the field twill; the field weave, fine; the field weave, wool; the field wood; the field brushed; the field plaster; the field page edges; the field reaction diffusion; the field water; the field burn; the field a page's own shape
in vec2 vUv;

// cloth, host quality
int pkQualityCount(int full, int least) { return clamp(int(float(full) * uQuality + 0.5), least, full); }

// pool in rain, soft, in a studio, camera; pool, touched, camera; matte under a sky, camera; cloth in haze, camera; sea under a sun and an artist's sky, camera; matte, camera
mat2 pkFootAxes(PkHit h) {
  vec2 ndc = pkFrag() / uView * 2.0 - 1.0;
  vec2 pxStep = 2.0 / uView;
  return mat2(pkFootAlong(h, pkRayAt(ndc + vec2(pxStep.x, 0.0))), pkFootAlong(h, pkRayAt(ndc + vec2(0.0, pxStep.y))));
}

// pool in rain, soft, in a studio, camera; pool, touched, camera; matte under a sky, camera; cloth in haze, camera; sea under a sun and an artist's sky, camera; matte, camera
mat2 pkFootNow = mat2(0.0);

// pool in rain, soft, in a studio, camera; pool, touched, camera; matte under a sky, camera; cloth in haze, camera; sea under a sun and an artist's sky, camera; matte, camera
mat2 pkFootprint() { return pkFootNow; }

// the field halftone
out float vR;

// the field halftone
out vec2 vLocal;

// the field sheet; the field twill; the field weave, fine; the field weave, wool; the field wood; the field brushed; the field plaster; the field page edges; the field reaction diffusion; the field water; the field burn; the field a page's own shape; every sheet
out vec2 vUv;

// every page; every field; every sheet
out vec4 o;

// every page; every field; every sheet
precision highp float;

// every page; every field; every sheet
precision highp int;

// every page
struct LightSum { vec3 diffuse; vec3 spec; };

// pool under a sky; pool in rain, soft, in a studio, camera; pool, touched, camera; sheen in a studio; foil in a studio; matte under an artist's sky; matte under a sky, camera; cloth in haze, camera
struct MatOut { vec3 albedo; float wrap; float spec; float rough; vec3 n; vec2 tdir; float aniso; vec3 transmit; float frost; vec4 grating; float diffract; vec4 film; float filmBase; float filmShare; float f0; float mirror; float blur; float blurRough; };

// sea under a sun and an artist's sky, camera
struct MatOut { vec3 albedo; float wrap; float spec; float rough; vec3 n; vec2 tdir; float aniso; vec3 transmit; float frost; vec4 grating; float diffract; vec4 film; float filmBase; float filmShare; float f0; float mirror; float glint; float glitD; float glitRate; float glitDrift; float blur; float blurRough; };

// matte; matte, all options; card casting; card casting, all options; paper lit from behind; paper with a lamp behind; key casting; key casting, bounce, gobo; lamp casting; pool; pool, all options; cloth; cloth, host quality; foil; film; matte, linear; matte, export; matte, tiled export; matte under a glow and a hazy lamp; burning paper and its ember; matte, camera; exported pictures
struct MatOut { vec3 albedo; float wrap; float spec; float rough; vec3 n; vec2 tdir; float aniso; vec3 transmit; float frost; vec4 grating; float diffract; vec4 film; float filmBase; float filmShare; float f0; float mirror; };

// pool in rain, soft, in a studio, camera; pool, touched, camera; matte under a sky, camera; cloth in haze, camera; sea under a sun and an artist's sky, camera; matte, camera
struct PkHit { vec3 dir; vec2 q; float dist; vec2 foot; float sky; };

// pool in rain, soft, in a studio, camera; pool, touched, camera; matte under a sky, camera; cloth in haze, camera; sea under a sun and an artist's sky, camera; matte, camera
struct Surf { vec2 uv; vec2 q; vec2 px; vec3 n; vec3 view; float height; float coverage; float ink; float slot; vec2 dir; float dirLen; vec2 rest; vec2 restUv; float param;
  float dist; vec2 foot; float sky;
};

// matte; matte, all options; card casting; card casting, all options; paper lit from behind; paper with a lamp behind; key casting; key casting, bounce, gobo; lamp casting; pool; pool, all options; cloth; cloth, host quality; foil; film; pool under a sky; sheen in a studio; foil in a studio; matte under an artist's sky; matte, linear; matte, export; matte, tiled export; matte under a glow and a hazy lamp; burning paper and its ember; exported pictures
struct Surf { vec2 uv; vec2 q; vec2 px; vec3 n; vec3 view; float height; float coverage; float ink; float slot; vec2 dir; float dirLen; vec2 rest; vec2 restUv; float param;
};

// the field twill
struct TwillWeave { vec2 c; vec2 cell; vec2 f; float m; float pw; float pf; };

// pool in rain, soft, in a studio, camera; pool, touched, camera
struct Water { float h; vec2 g; vec3 hess; vec2 v; };

// pool; pool, all options; pool under a sky; the field water
struct Water { float h; vec2 g; vec3 hess; };

// pool; pool, all options; pool under a sky; pool in rain, soft, in a studio, camera; pool, touched, camera; sea under a sun and an artist's sky, camera
struct WaterSample { float h; vec2 slope; vec2 spread; };

// burning paper and its ember; the field burn
uniform float pkBurnRag, pkBurnD, pkBurnBand, pkBurnTear, pkBurnLinger;

// the field halftone
uniform float uCell, uAngle, uGrow;

// the field halftone
uniform float uFilm;

// every page
uniform float uGrain;

// every page; the sheet under a camera
uniform float uHasDir, uHasParam;

// the sheet under a camera
uniform float uHasDir;

// cloth, host quality
uniform float uQuality;

// the field reaction diffusion
uniform float uScale;

// matte, all options; card casting, all options; pool, all options
uniform float uScreenAngle;

// matte, all options; card casting, all options; pool, all options
uniform float uScreenCell;

// sea under a sun and an artist's sky, camera
uniform float uSeaMetres;

// sea under a sun and an artist's sky, camera
uniform float uSeaSeed;

// every page
uniform float uSeed;

// every page
uniform float uTime, uDetail, uInkOn;

// the field sheet; the field twill; the field weave, fine; the field weave, wool; the field wood; the field brushed; the field plaster; the field page edges; the field water; the field burn; the field a page's own shape
uniform float uTime, uDt, uDetail, uSeed;

// the field twill
uniform float uWales, uAngle, uScale;

// the field sheet
uniform float uWarp;

// pool; pool, all options; pool under a sky; pool in rain, soft, in a studio, camera; pool, touched, camera
uniform float uWaterHasLayer, uWaterLayerRise;

// pool, touched, camera
uniform float uWaterTouch[40];

// pool, touched, camera
uniform float uWaterTouches;

// pool; pool, all options; pool under a sky; pool in rain, soft, in a studio, camera; pool, touched, camera
uniform float uWaterWaves, uWaterSpeed, uWaterDepth, uWaterIor, uWaterFloor, uWaterRise, uWaterHasRise;

// the field water
uniform float uWaves, uSpeed, uDepth;

// every sheet
uniform float uWritesDir, uWritesParam;

// matte under an artist's sky
uniform float u_artistSky_0_fill, u_artistSky_0_mirror;

// sea under a sun and an artist's sky, camera
uniform float u_artistSky_1_fill, u_artistSky_1_mirror;

// cloth; cloth, host quality; cloth in haze, camera
uniform float u_denim_1_wear, u_denim_1_dye;

// burning paper and its ember
uniform float u_ember_1_level, u_ember_1_reach;

// film
uniform float u_film_0_ior, u_film_0_base, u_film_0_pull, u_film_0_target, u_film_0_rough;

// foil; foil in a studio
uniform float u_foil_0_spacing, u_foil_0_orders, u_foil_0_pull, u_foil_0_target, u_foil_0_rough;

// cloth; cloth, host quality
uniform float u_glass_3_frost, u_glass_3_transmit, u_glass_3_rim, u_glass_3_rimWidth, u_glass_3_gloss, u_glass_3_etch;

// matte under a glow and a hazy lamp
uniform float u_glow_0_radius, u_glow_0_level, u_glow_0_tint, u_glow_0_count;

// key casting, bounce, gobo
uniform float u_key_0_bounce;

// key casting, bounce, gobo
uniform float u_key_0_goboAspect;

// key casting, bounce, gobo
uniform float u_key_0_goboFrame;

// key casting, bounce, gobo
uniform float u_key_0_goboHeight;

// key casting, bounce, gobo
uniform float u_key_0_goboPattern;

// key casting, bounce, gobo
uniform float u_key_0_goboScale;

// key casting, bounce, gobo
uniform float u_key_0_goboSoft;

// key casting, bounce, gobo
uniform float u_key_0_goboSway;

// card casting; card casting, all options; key casting; key casting, bounce, gobo; cloth; cloth, host quality; foil; cloth in haze, camera
uniform float u_key_0_soft;

// matte; matte, all options; card casting; card casting, all options; paper lit from behind; paper with a lamp behind; key casting; key casting, bounce, gobo; cloth; cloth, host quality; foil; film; sheen in a studio; matte, linear; matte, export; matte, tiled export; matte under a sky, camera; cloth in haze, camera; burning paper and its ember; matte, camera; exported pictures
uniform float u_key_0_specular;

// paper lit from behind
uniform float u_key_1_specular;

// lamp casting
uniform float u_lamp_0_soft;

// lamp casting
uniform float u_lamp_0_specular;

// matte under a glow and a hazy lamp
uniform float u_lamp_1_scatter;

// paper with a lamp behind; matte under a glow and a hazy lamp
uniform float u_lamp_1_specular;

// paper lit from behind; paper with a lamp behind; cloth; cloth, host quality; cloth in haze, camera; burning paper and its ember
uniform float u_paper_0_fibre, u_paper_0_translucency;

// paper lit from behind; paper with a lamp behind; burning paper and its ember
uniform float u_paper_0_transmit;

// card casting; card casting, all options
uniform float u_paper_1_fibre, u_paper_1_translucency;

// exported pictures
uniform float u_picture_0_spec;

// sheen in a studio
uniform float u_sheen_0_rough, u_sheen_0_aniso;

// cloth; cloth, host quality
uniform float u_sheen_2_rough, u_sheen_2_aniso;

// pool under a sky
uniform float u_sky_0_fill, u_sky_0_mirror;

// matte under a sky, camera; cloth in haze, camera
uniform float u_sky_1_fill, u_sky_1_mirror;

// pool in rain, soft, in a studio, camera; pool, touched, camera; foil in a studio
uniform float u_studio_0_fill, u_studio_0_mirror, u_studio_0_edge;

// pool in rain, soft, in a studio, camera; pool, touched, camera; foil in a studio
uniform float u_studio_0_om0, u_studio_0_om1, u_studio_0_om2, u_studio_0_om3;

// sheen in a studio
uniform float u_studio_1_fill, u_studio_1_mirror, u_studio_1_edge;

// sheen in a studio
uniform float u_studio_1_om0, u_studio_1_om1, u_studio_1_om2, u_studio_1_om3;

// sea under a sun and an artist's sky, camera
uniform float u_sun_0_discCos;

// sea under a sun and an artist's sky, camera
uniform float u_sun_0_discGain;

// sea under a sun and an artist's sky, camera
uniform float u_sun_0_glowCos;

// sea under a sun and an artist's sky, camera
uniform float u_sun_0_glowPeak;

// sea under a sun and an artist's sky, camera
uniform float u_sun_0_specular;

// pool; pool, all options
uniform float u_throughWater_0_caustic;

// pool; pool, all options
uniform float u_throughWater_0_in_specular;

// pool in rain, soft, in a studio, camera; pool, touched, camera; sea under a sun and an artist's sky, camera
uniform float u_water_0_body;

// sea under a sun and an artist's sky, camera
uniform float u_water_0_glint, u_water_0_glitD, u_water_0_glitRate, u_water_0_glitDrift;

// pool in rain, soft, in a studio, camera
uniform float u_water_0_soft;

// matte, export; matte, tiled export
uniform int uExportChannel;

// the field halftone
uniform int uN;

// the sheet under a camera
uniform int uSlot, uSlots;

// matte, all options; card casting, all options; pool, all options
uniform mat3 uTilt;

// pool in rain, soft, in a studio, camera; pool, touched, camera; matte under a sky, camera; cloth in haze, camera; sea under a sun and an artist's sky, camera; matte, camera
uniform mat4 uInvViewProj;

// the sheet under a camera
uniform sampler2D uDir;

// every page
uniform sampler2D uDirTex;

// every sheet
uniform sampler2D uPrev, uField, uPrevDir, uFieldDir;

// the field sheet; the field twill
uniform sampler2D uRest;

// matte, all options; card casting, all options; pool, all options; cloth; cloth, host quality; cloth in haze, camera
uniform sampler2D uRestTex;

// the sheet under a camera
uniform sampler2D uSheet, uDirTex;

// every page; every sheet
uniform sampler2D uSheet;

// the field halftone
uniform sampler2D uSrc;

// the field reaction diffusion
uniform sampler2D uState;

// pool; pool, all options; pool under a sky; pool in rain, soft, in a studio, camera; pool, touched, camera
uniform sampler2D uWaterLayer;

// pool; pool, all options; pool under a sky; pool in rain, soft, in a studio, camera; pool, touched, camera
uniform sampler2D uWaterRiseMap;

// cloth in haze, camera
uniform sampler2D u_denim_1_derived;

// exported pictures
uniform sampler2D u_picture_0_color, u_picture_0_normal, u_picture_0_rough;

// pool; pool, all options; pool under a sky
uniform sampler2D u_water_0_under;

// cloth in haze, camera; matte under a glow and a hazy lamp
uniform vec2 uAir;

// the field reaction diffusion
uniform vec2 uAmp;

// the field reaction diffusion
uniform vec2 uCover;

// matte, tiled export
uniform vec2 uExportShift;

// the field reaction diffusion
uniform vec2 uFK;

// every page
uniform vec2 uOrigin;

// the field sheet; the field twill; the field weave, fine; the field weave, wool; the field wood; the field brushed; the field plaster; the field page edges; the field halftone; the field water; the field burn; the field a page's own shape
uniform vec2 uRes;

// sea under a sun and an artist's sky, camera
uniform vec2 uSeaSteep;

// sea under a sun and an artist's sky, camera
uniform vec2 uSeaWind;

// every page
uniform vec2 uSheetSize, uView;

// the sheet under a camera
uniform vec2 uSheetSize;

// every sheet
uniform vec2 uSize, uGrid;

// the field sheet; the field twill; the field weave, fine; the field weave, wool; the field wood; the field brushed; the field plaster; the field page edges; the field water; the field burn; the field a page's own shape
uniform vec2 uTileShift;

// pool; pool, all options; pool under a sky; pool in rain, soft, in a studio, camera; pool, touched, camera
uniform vec2 uWaterLayerShift;

// pool in rain, soft, in a studio, camera
uniform vec2 uWaterRain;

// pool; pool, all options; pool under a sky; pool in rain, soft, in a studio, camera; pool, touched, camera
uniform vec2 uWaterShift;

// film
uniform vec2 u_film_0_range;

// matte under a glow and a hazy lamp
uniform vec2 u_glow_0_at;

// key casting, bounce, gobo
uniform vec2 u_key_0_goboOrigin;

// key casting, bounce, gobo
uniform vec2 u_key_0_goboPanes;

// key casting, bounce, gobo
uniform vec2 u_key_0_goboTilt;

// lamp casting
uniform vec2 u_lamp_0_edge;

// paper with a lamp behind; matte under a glow and a hazy lamp
uniform vec2 u_lamp_1_edge;

// pool in rain, soft, in a studio, camera; pool, touched, camera; foil in a studio
uniform vec2 u_studio_0_s0, u_studio_0_s1, u_studio_0_s2, u_studio_0_s3;

// sheen in a studio
uniform vec2 u_studio_1_s0, u_studio_1_s1, u_studio_1_s2, u_studio_1_s3;

// burning paper and its ember; the field burn
uniform vec3 pkBurnFrom;

// pool in rain, soft, in a studio, camera; pool, touched, camera; matte under a sky, camera; cloth in haze, camera; sea under a sun and an artist's sky, camera; matte, camera
uniform vec3 uEye;

// every page
uniform vec3 uGround, uInk, uRamp[5];

// matte, all options; card casting, all options; pool, all options
uniform vec3 uScreenGround;

// every page
uniform vec3 uUp;

// matte; matte, all options; card casting; card casting, all options; key casting; key casting, bounce, gobo; pool; pool, all options; cloth; cloth, host quality; foil; pool under a sky
uniform vec3 u_ambient_1_colour;

// matte under an artist's sky
uniform vec3 u_artistSky_0_horizon;

// matte under an artist's sky
uniform vec3 u_artistSky_0_sol;

// matte under an artist's sky
uniform vec3 u_artistSky_0_sunDir;

// matte under an artist's sky
uniform vec3 u_artistSky_0_warm;

// matte under an artist's sky
uniform vec3 u_artistSky_0_zenith;

// sea under a sun and an artist's sky, camera
uniform vec3 u_artistSky_1_horizon;

// sea under a sun and an artist's sky, camera
uniform vec3 u_artistSky_1_sol;

// sea under a sun and an artist's sky, camera
uniform vec3 u_artistSky_1_sunDir;

// sea under a sun and an artist's sky, camera
uniform vec3 u_artistSky_1_warm;

// sea under a sun and an artist's sky, camera
uniform vec3 u_artistSky_1_zenith;

// cloth; cloth, host quality; cloth in haze, camera
uniform vec3 u_denim_1_tone, u_denim_1_away;

// burning paper and its ember
uniform vec3 u_ember_1_edge, u_ember_1_core;

// film
uniform vec3 u_film_0_tone, u_film_0_away;

// foil; foil in a studio
uniform vec3 u_foil_0_tone, u_foil_0_away;

// cloth; cloth, host quality
uniform vec3 u_glass_3_tone, u_glass_3_away;

// matte; matte, all options; card casting; card casting, all options; paper lit from behind; paper with a lamp behind; key casting; key casting, bounce, gobo; cloth; cloth, host quality; foil; film; sheen in a studio; matte, linear; matte, export; matte, tiled export; matte under a sky, camera; cloth in haze, camera; burning paper and its ember; matte, camera; exported pictures
uniform vec3 u_key_0_colour;

// matte; matte, all options; card casting; card casting, all options; paper lit from behind; paper with a lamp behind; key casting; key casting, bounce, gobo; cloth; cloth, host quality; foil; film; sheen in a studio; matte, linear; matte, export; matte, tiled export; matte under a sky, camera; cloth in haze, camera; burning paper and its ember; matte, camera; exported pictures
uniform vec3 u_key_0_dir;

// card casting; card casting, all options; key casting; key casting, bounce, gobo; cloth; cloth, host quality; foil; cloth in haze, camera
uniform vec3 u_key_0_rayDir;

// matte; matte, all options; card casting; card casting, all options; paper lit from behind; paper with a lamp behind; key casting; key casting, bounce, gobo; cloth; cloth, host quality; foil; film; sheen in a studio; matte, linear; matte, export; matte, tiled export; matte under a sky, camera; cloth in haze, camera; burning paper and its ember; matte, camera; exported pictures
uniform vec3 u_key_0_specDir;

// paper lit from behind
uniform vec3 u_key_1_colour;

// paper lit from behind
uniform vec3 u_key_1_dir;

// paper lit from behind
uniform vec3 u_key_1_specDir;

// lamp casting
uniform vec3 u_lamp_0_aim;

// lamp casting
uniform vec3 u_lamp_0_at;

// lamp casting
uniform vec3 u_lamp_0_colour;

// lamp casting
uniform vec3 u_lamp_0_rayAt;

// paper with a lamp behind; matte under a glow and a hazy lamp
uniform vec3 u_lamp_1_aim;

// paper with a lamp behind; matte under a glow and a hazy lamp
uniform vec3 u_lamp_1_at;

// paper with a lamp behind; matte under a glow and a hazy lamp
uniform vec3 u_lamp_1_colour;

// matte; matte, all options; card casting; card casting, all options; key casting; key casting, bounce, gobo; lamp casting; matte under an artist's sky; matte, linear; matte, export; matte, tiled export; matte under a sky, camera; matte under a glow and a hazy lamp; matte, camera
uniform vec3 u_matte_0_tone, u_matte_0_away;

// pool under a sky
uniform vec3 u_matte_1_tone, u_matte_1_away;

// paper lit from behind; paper with a lamp behind; cloth; cloth, host quality; cloth in haze, camera; burning paper and its ember
uniform vec3 u_paper_0_tone, u_paper_0_away;

// card casting; card casting, all options
uniform vec3 u_paper_1_tone, u_paper_1_away;

// sheen in a studio
uniform vec3 u_sheen_0_tone, u_sheen_0_away;

// cloth; cloth, host quality
uniform vec3 u_sheen_2_tone, u_sheen_2_away;

// pool under a sky
uniform vec3 u_sky_0_horizon;

// pool under a sky
uniform vec3 u_sky_0_zenith;

// matte under a sky, camera; cloth in haze, camera
uniform vec3 u_sky_1_horizon;

// matte under a sky, camera; cloth in haze, camera
uniform vec3 u_sky_1_zenith;

// pool in rain, soft, in a studio, camera; pool, touched, camera; foil in a studio
uniform vec3 u_studio_0_c0, u_studio_0_c1, u_studio_0_c2, u_studio_0_c3;

// pool in rain, soft, in a studio, camera; pool, touched, camera; foil in a studio
uniform vec3 u_studio_0_col0, u_studio_0_col1, u_studio_0_col2, u_studio_0_col3;

// pool in rain, soft, in a studio, camera; pool, touched, camera; foil in a studio
uniform vec3 u_studio_0_walls;

// sheen in a studio
uniform vec3 u_studio_1_c0, u_studio_1_c1, u_studio_1_c2, u_studio_1_c3;

// sheen in a studio
uniform vec3 u_studio_1_col0, u_studio_1_col1, u_studio_1_col2, u_studio_1_col3;

// sheen in a studio
uniform vec3 u_studio_1_walls;

// sea under a sun and an artist's sky, camera
uniform vec3 u_sun_0_colour;

// sea under a sun and an artist's sky, camera
uniform vec3 u_sun_0_dir;

// sea under a sun and an artist's sky, camera
uniform vec3 u_sun_0_specDir;

// pool; pool, all options
uniform vec3 u_throughWater_0_in_colour;

// pool; pool, all options
uniform vec3 u_throughWater_0_in_dir;

// pool; pool, all options
uniform vec3 u_throughWater_0_in_specDir;

// pool; pool, all options
uniform vec3 u_throughWater_0_ldir;

// the field brushed
uniform vec4 uBrush;

// the field reaction diffusion
uniform vec4 uFreqF;

// the field reaction diffusion
uniform vec4 uFreqK;

// every sheet
uniform vec4 uMask;

// the field page edges
uniform vec4 uPages;

// the field reaction diffusion
uniform vec4 uPhase;

// the field plaster
uniform vec4 uPlaster;

// matte, all options; card casting, all options; pool, all options
uniform vec4 uScreenSlots;

// the field weave, fine; the field weave, wool
uniform vec4 uWeave;

// the field wood
uniform vec4 uWood;

// matte under an artist's sky
uniform vec4 u_artistSky_0_shape;

// sea under a sun and an artist's sky, camera
uniform vec4 u_artistSky_1_shape;

// matte under a glow and a hazy lamp
uniform vec4 u_glow_0_hues;

// the field reaction diffusion
vec2 S(ivec2 p) { return texelFetch(uState, (p + NN) & (NN - 1), 0).xy; }

// every page; the field sheet; the field twill; the field weave, fine; the field weave, wool; the field wood; the field brushed; the field plaster; the field page edges; the field water; the field burn; the field a page's own shape
vec2 _mod289(vec2 x) { return x - floor(x * (1.0 / 289.0)) * 289.0; }

// matte, tiled export; the field sheet; the field twill; the field weave, fine; the field weave, wool; the field wood; the field brushed; the field plaster; the field page edges; the field water; the field burn; the field a page's own shape
vec2 _pkTileGrad(vec2 cell, vec2 period, vec2 seed) {
  vec2 w = pkWrap(cell, period);
  return normalize(hash22(w + seed * 157.0) * 2.0 - 1.0 + 1e-4);
}

// matte, all options; card casting, all options; pool, all options; every sheet
vec2 _restBytes(float v) { float n = clamp(floor(v * 8.0 + 0.5) + 32768.0, 0.0, 65535.0); float hi = floor(n / 256.0); return vec2(hi, n - hi * 256.0) / 255.0; }

// matte, all options; card casting, all options; pool, all options; every sheet
vec2 dirDecode(vec4 e) { return e.xy * 2.0 - 1.0; }

// matte; card casting; paper lit from behind; paper with a lamp behind; key casting; key casting, bounce, gobo; lamp casting; pool; cloth; cloth, host quality; foil; film; pool under a sky; pool in rain, soft, in a studio, camera; pool, touched, camera; sheen in a studio; foil in a studio; matte under an artist's sky; matte, linear; matte, export; matte, tiled export; matte under a sky, camera; cloth in haze, camera; matte under a glow and a hazy lamp; burning paper and its ember; sea under a sun and an artist's sky, camera; matte, camera; exported pictures; every field; every sheet
vec2 dirDecode(vec4 e) { return e.xy; }

// the field twill
vec2 fieldDir(vec2 uv, vec2 q) {
  return twillDir(q, uWales, uAngle);
}

// every page
vec2 frostTap(int k) {
  if (k == 0) return vec2(0.0);
  float a = float(k) * 2.39996323;
  return sqrt(float(k) / float(FROST_TAPS - 1)) * vec2(cos(a), sin(a));
}

// every page; the field sheet; the field twill; the field weave, fine; the field weave, wool; the field wood; the field brushed; the field plaster; the field page edges; the field water; the field burn; the field a page's own shape
vec2 hash22(vec2 p) { vec3 p3 = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973)); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.xx + p3.yz) * p3.zy); }

// pool in rain, soft, in a studio, camera
vec2 pkBlurVar = vec2(0.0);

// burning paper and its ember; the field burn
vec2 pkBurnOff() { return vec2(hash11(uSeed * 1.37 + 3.1), hash11(uSeed * 2.11 + 8.7)) * 100.0; }

// pool in rain, soft, in a studio, camera; pool, touched, camera; matte under a sky, camera; cloth in haze, camera; sea under a sun and an artist's sky, camera; matte, camera
vec2 pkFootAlong(PkHit h, vec3 next) {
  vec3 dd = next - h.dir;
  return h.dist * (dd.xy - h.dir.xy * (dd.z / h.dir.z));
}

// every page
vec2 pkFrag() { return gl_FragCoord.xy - uOrigin; }

// sea under a sun and an artist's sky, camera
vec2 pkSeaP = vec2(0.0);

// sea under a sun and an artist's sky, camera
vec2 pkSeaVTot = vec2(0.0);

// pool in rain, soft, in a studio, camera; pool, touched, camera; matte under a sky, camera; cloth in haze, camera; sea under a sun and an artist's sky, camera; matte, camera
vec2 pkSheetGx = vec2(0.0), pkSheetGy = vec2(0.0);

// pool in rain, soft, in a studio, camera; pool, touched, camera; matte under a sky, camera; cloth in haze, camera; sea under a sun and an artist's sky, camera; matte, camera
vec2 pkSlopeSpread = vec2(0.0);

// matte, tiled export; the field sheet; the field twill; the field weave, fine; the field weave, wool; the field wood; the field brushed; the field plaster; the field page edges; the field water; the field burn; the field a page's own shape
vec2 pkWrap(vec2 k, vec2 n) { return floor(mod(k + 0.5, n)); }

// film
vec2 pk_filmBase(float ior, float metal, float nm) {
  float top = ior > 1.0 ? PK_FILM_PI : 0.0;
  if (metal < 0.5) return vec2(pk_filmF0(ior, PK_FILM_BASE_IOR), mod((ior < PK_FILM_BASE_IOR ? PK_FILM_PI : 0.0) - top, PK_FILM_TAU));
  vec2 nk = pk_filmIron(nm);
  vec2 over = vec2(ior - nk.x, -nk.y);
  vec2 under = vec2(ior + nk.x, nk.y);
  return vec2(dot(over, over) / dot(under, under), mod(atan(over.y, over.x) - atan(under.y, under.x) - top, PK_FILM_TAU));
}

// film
vec2 pk_filmIron(float nm) {
  const vec2 A = vec2(2.5900, 2.7700);
  const vec2 B = vec2(2.9500, 2.9300);
  const vec2 C = vec2(2.9200, 3.1000);
  if (nm <= 451.0000) return A;
  if (nm <= 549.0000) return mix(A, B, (nm - 451.0000) / 98.0000);
  if (nm <= 659.0000) return mix(B, C, (nm - 549.0000) / 110.0000);
  return C;
}

// matte; card casting; paper lit from behind; paper with a lamp behind; key casting; key casting, bounce, gobo; lamp casting; pool; cloth; cloth, host quality; foil; film; pool under a sky; pool in rain, soft, in a studio, camera; pool, touched, camera; sheen in a studio; foil in a studio; matte under an artist's sky; matte, linear; matte, export; matte, tiled export; matte under a sky, camera; cloth in haze, camera; matte under a glow and a hazy lamp; burning paper and its ember; sea under a sun and an artist's sky, camera; matte, camera; exported pictures; every field; every sheet
vec2 restDecode(vec4 e) { return e.xy; }

// matte, all options; card casting, all options; pool, all options; every sheet
vec2 restDecode(vec4 e) { vec4 b = floor(e * 255.0 + 0.5); return (vec2(b.x * 256.0 + b.y, b.z * 256.0 + b.w) - 32768.0) / 8.0; }

// every field; every sheet
vec2 restOffsetHere(sampler2D tex) { return restDecode(texelFetch(tex, ivec2(gl_FragCoord.xy), 0)); }

// the field twill
vec2 twillDir(vec2 q, float wales, float angle) {
  TwillWeave w = twillWeave(q, wales, angle);
  float warp = angle + atan(1.0 / TWILL_RATIO);
  return vec2(cos(warp), sin(warp)) * (w.m > 2.5 ? 0.6 : 1.0);
}

// the field twill
vec2 twillRelief(vec2 q, float wales, float angle, float side, float detail) {
  TwillWeave w = twillWeave(q, wales, angle);
  bool weft = w.m > 2.5;
  float across = weft ? twillYarn(w.f.y) : twillYarn(w.f.x);
  float along = (2.0 - w.m + w.f.y) / 3.0;
  float weaveH = weft ? 0.55 * across : mix(0.25, 1.0, across) * pow(sin(TWILL_PI * clamp(along, 0.0, 1.0)), 0.35);
  float pitch = weft ? w.pf : w.pw;
  vec2 axis = weft ? w.c.yx : w.c;
  float twist = sin(2.0 * TWILL_PI * (axis.y + axis.x * 1.4) / (pitch * 0.7));
  float slub = snoise(vec2((weft ? w.cell.y : w.cell.x) * 13.1 + uSeed, axis.y / (weft ? w.pw : w.pf) * 0.45));
  float fuzz = snoise(q * side * 0.7 + uSeed * 0.37);
  float thread = (0.55 * twist + 0.3 * slub) * across + 0.15 * fuzz;
  return vec2(TWILL_WEAVE * weaveH, TWILL_THREAD * detail * thread);
}

// pool; pool, all options; pool under a sky; pool in rain, soft, in a studio, camera; pool, touched, camera
vec2 waterFloorUv(vec2 x) { return (x - uWaterShift) / (uSheetSize / min(uSheetSize.x, uSheetSize.y)) + 0.5; }

// pool; pool, all options; pool under a sky; pool in rain, soft, in a studio, camera; pool, touched, camera
vec2 waterLayerAt(vec2 x) {
  vec2 uv = (x - uWaterLayerShift) / (uSheetSize / min(uSheetSize.x, uSheetSize.y)) + 0.5;
  if (any(lessThan(uv, vec2(0.0))) || any(greaterThan(uv, vec2(1.0)))) return vec2(0.0);
  return texture(uWaterLayer, uv).rg;
}

// pool; pool, all options; pool under a sky; pool in rain, soft, in a studio, camera; pool, touched, camera
vec2 waterLayerOver(vec2 ly, vec2 seen) { return waterBed(seen) < waterLayerDepth() ? vec2(0.0) : waterLayerAt(ly); }

// pool; pool, all options; pool under a sky; pool in rain, soft, in a studio, camera; pool, touched, camera
vec2 waterLayerSeen(vec2 q, vec2 g) { return q + waterView(g, uWaterIor, waterLayerDepth()); }

// pool; pool, all options; pool under a sky; pool in rain, soft, in a studio, camera; pool, touched, camera
vec2 waterSeen(vec2 q, vec2 g) {
  vec2 d = waterView(g, uWaterIor, 1.0);
  vec2 x = q + d * uWaterFloor;
  x = q + d * waterBed(x);
  return q + d * waterBed(x);
}

// pool; pool, all options; pool under a sky; pool in rain, soft, in a studio, camera; pool, touched, camera
vec2 waterView(vec2 g, float ior, float bed) {
  vec3 n = normalize(vec3(-g, 1.0));
  vec3 r = refract(vec3(0.0, 0.0, -1.0), n, 1.0 / ior);
  return r.xy / max(-r.z, 1e-3) * bed;
}

// the field weave, fine
vec2 weaveThread(float a, float b, float n, float salt, vec2 seed, float parity) {
  float ia = floor(a * n);
  float f = fract(a * n) - 0.5;
  float id = pkWrap(ia, n);
  float sgn = mod(id, 2.0) * 2.0 - 1.0;
  float r = hash21(vec2(id, salt) + seed * 157.0);
  float thick = 1.0 + 0.2 * (r * 2.0 - 1.0);
  float lift = 0.5 + 0.5 * parity * (-sgn) * sin(3.14159265 * b * n);
  float slub = pkTileNoise(vec2(b * 6.0, id * 0.37 + salt), vec2(6.0, n), seed + salt) * 0.5 + 0.5;
  float prof = max(0.0, 1.0 - 4.0 * f * f);
  float body = prof * (0.35 + (1.0 - 0.35) * lift) * thick * (1.0 + 0.3 * (slub - 0.5));
  float fw = max(fwidth(a), fwidth(b)) * 12.0 * n;
  float stri = sin(6.2831853 * (12.0 * f + 290.0 * b + r)) * (1.0 - smoothstep(0.35, 0.5, fw));
  float h = body + uDetail * 0.05454545454545454 * prof * lift * stri;
  return vec2(h, mix(r, slub, 0.4));
}

// the field weave, wool
vec2 weaveYarn(float a, float b, float n, float salt, vec2 seed, float parity) {
  float ia = floor(a * n);
  float f = fract(a * n) - 0.5;
  float id = pkWrap(ia, n);
  float sgn = mod(id, 2.0) * 2.0 - 1.0;
  float r = hash21(vec2(id, salt) + seed * 157.0);
  float thick = 1.0 + 0.12 * (r * 2.0 - 1.0);
  float sw = parity * (-sgn) * sin(3.14159265 * b * n);
  float lift = 0.5 + 0.5 * sign(sw) * pow(abs(sw), 0.5);
  float slub = pkTileNoise(vec2(b * 8.0, id * 0.37 + salt), vec2(8.0, n), seed + salt) * 0.5 + 0.5;
  float swell = thick * (1.0 + 0.25 * (slub - 0.5));
  float width = min(1.0, (0.55 + 0.41999999999999993 * lift) * swell);
  float prof = max(0.0, 1.0 - pow(abs(2.0 * f) / width, 3.0));
  float body = prof * (0.2 + (1.0 - 0.2) * lift) * swell;
  float turn = 22.0 * b + 0.3178639542275906 * f + r;
  float plyRidge = 0.5 + 0.5 * cos(6.2831853 * 2.0 * turn);
  body *= 1.0 - 0.3 * (1.0 - plyRidge);
  float fw = max(fwidth(a), fwidth(b)) * 16.0 * n;
  float stri = sin(6.2831853 * (16.0 * f + 1126.0 * b + r)) * (1.0 - smoothstep(0.35, 0.5, fw));
  float h = body + uDetail * 0.03428571428571429 * prof * lift * stri;
  float wander = pkTileNoise(vec2(b * 21.0, id * 0.53 + salt + 2.0), vec2(21.0, n), seed + salt + 3.0) * 0.5 + 0.5;
  float hatch = 0.5 + 0.5 * cos(6.2831853 * turn);
  float ink = 0.1 * mix(slub, r, 0.6) + 0.22 * wander + 0.2 * hatch;
  return vec2(h, ink);
}

// the field wood
vec2 woodNoise1(float x, float k) {
  float i = floor(x), f = x - i;
  float a = hash11(i * 1.731 + k), b = hash11((i + 1.0) * 1.731 + k);
  float s = f * f * (3.0 - 2.0 * f);
  return vec2(mix(a, b, s), (b - a) * 6.0 * f * (1.0 - f));
}

// every page
vec3 _fromOklab(vec3 c) {
  float l = c.x + 0.3963377774 * c.y + 0.2158037573 * c.z;
  float m = c.x - 0.1055613458 * c.y - 0.0638541728 * c.z;
  float s = c.x - 0.0894841775 * c.y - 1.2914855480 * c.z;
  l = l * l * l; m = m * m * m; s = s * s * s;
  return vec3(4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
             -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
             -0.0041960863 * l - 0.7034186147 * m + 1.7076147010 * s);
}

// every page
vec3 _grain(vec3 c, float g) {
  if (uGrain <= 0.0) return c;
  vec3 lab = _toOklab(c);
  lab.x = max(lab.x + uGrain * g, 0.0);
  return max(_fromOklab(lab), 0.0);
}

// every page; the field sheet; the field twill; the field weave, fine; the field weave, wool; the field wood; the field brushed; the field plaster; the field page edges; the field water; the field burn; the field a page's own shape
vec3 _mod289(vec3 x) { return x - floor(x * (1.0 / 289.0)) * 289.0; }

// every page; the field sheet; the field twill; the field weave, fine; the field weave, wool; the field wood; the field brushed; the field plaster; the field page edges; the field water; the field burn; the field a page's own shape
vec3 _permute(vec3 x) { return _mod289(((x * 34.0) + 1.0) * x); }

// every page
vec3 _shoulder(vec3 c) {
  const float k = 0.8;
  return min(c, vec3(k)) + (1.0 - k) * (1.0 - exp(-max(c - k, 0.0) / (1.0 - k)));
}

// every page
vec3 _toOklab(vec3 c) {
  float l = 0.4122214708 * c.r + 0.5363325363 * c.g + 0.0514459929 * c.b;
  float m = 0.2119034982 * c.r + 0.6806995451 * c.g + 0.1073969566 * c.b;
  float s = 0.0883024619 * c.r + 0.2817188376 * c.g + 0.6299787005 * c.b;
  l = pow(_cut(l), 1.0 / 3.0); m = pow(_cut(m), 1.0 / 3.0); s = pow(_cut(s), 1.0 / 3.0);
  return vec3(0.2104542553 * l + 0.7936177850 * m - 0.0040720468 * s,
              1.9779984951 * l - 2.4285922050 * m + 0.4505937099 * s,
              0.0259040371 * l + 0.7827717662 * m - 0.8086757660 * s);
}

// key casting, bounce, gobo
vec3 bounce_key_0(Surf s, MatOut m) { return pkBounce(u_key_0_colour, u_key_0_bounce, normalize(u_key_0_dir), s.n); }

// sea under a sun and an artist's sky, camera
vec3 dome_sun_0(Surf s) {
  vec3 l = normalize(u_sun_0_dir);
  if (dot(l, uUp) <= 0.0) return vec3(0.0);
  float c = dot(-s.view, l);
  float g = max((c - u_sun_0_glowCos) / (1.0 - u_sun_0_glowCos), 0.0);
  float k = (c >= u_sun_0_discCos ? u_sun_0_discGain : 0.0) + u_sun_0_glowPeak * g * g;
  return u_sun_0_colour / max(l.z, 0.2) * k;
}

// film
vec3 filmSpec(MatOut m, vec3 n, vec3 l, vec3 view, float lightSpec) {
  if (dot(n, l) <= 0.0 || dot(n, view) <= 0.0) return vec3(0.0);
  float lobe = specLobe(m, n, l, view, lightSpec);
  if (lobe < 1e-5) return vec3(0.0);
  float ior = m.film.y;
  float cosI = clamp(dot(view, normalize(l + view)), 0.0, 1.0);
  float sinT = sqrt(1.0 - cosI * cosI) / ior;
  float cosT = sqrt(max(1.0 - sinT * sinT, 0.0));
  float opd = 2.0 * ior * m.film.x * cosT;
  float f12 = pk_filmF0(1.0, ior);
  float r12 = pkSchlick(f12, cosI);
  float t12 = 1.0 - r12;
  float peak = sqrt(f12) + (1.0 - f12) * sqrt(pk_filmBase(ior, m.filmBase, 549.0000).x);
  vec3 sum = vec3(0.0);
  for (int i = 0; i < PK_FILM_TAPS; i++) {
    float nm = 380.0 + 10.0 * float(i);
    vec2 base = pk_filmBase(ior, m.filmBase, nm);
    float r23 = pkSchlick(base.x, cosT);
    sum += (r12 + t12 * t12 * r23 + 2.0 * t12 * sqrt(r12 * r23) * cos(PK_FILM_TAU * opd / nm + base.y)) * pk_spectrum(nm);
  }
  vec3 c = max(sum * PK_SPECTRUM_WHITE * PK_FILM_NORM / max(peak * peak, 1e-4), vec3(0.0));
  float y = dot(c, PK_SPECTRUM_Y);
  if (y <= 0.0) return vec3(0.0);
  return lobe * y * pk_bandPull(c / y, m.film.z, int(m.film.w + 0.5));
}

// every page
vec3 finish(vec3 c, vec2 fragCoord) { return finish(c, fragCoord, 0.0); }

// every page
vec3 finish(vec3 c, vec2 fragCoord, float keepGrain) {
  c = max(c, 0.0);
  float g = hash21(fragCoord + fract(uSeed * 0.6180339887) * 1013.0) - 0.5;
  c = keepGrain > 0.0 ? _grain(_shoulder(c), g) : _shoulder(_grain(c, g));
  c = srgbEncode(c);
  float ign = fract(52.9829189 * fract(dot(fragCoord, vec2(0.06711056, 0.00583715))));
  return c + (ign - 0.5) / 255.0;
}

// foil; foil in a studio
vec3 gratingSpec(MatOut m, vec3 n, vec3 l, vec3 view, float lightSpec) {
  if (dot(n, l) <= 0.0 || dot(n, view) <= 0.0) return vec3(0.0);
  vec3 g = vec3(m.tdir, 0.0);
  vec3 nf = n;
  vec3 along = normalize(g - nf * dot(g, nf) + 1e-6);
  vec3 across = cross(nf, along);
  vec3 w = l + view;
  vec3 hv = normalize(w);
  float hn = max(dot(hv, n), 1e-3);
  float a = dot(hv, along) / max(m.rough, 0.02);
  float lobe = m.spec * lightSpec * exp(-a * a / (hn * hn));
  if (lobe < 1e-5) return vec3(0.0);
  float u = abs(dot(across, w));
  int target = int(m.grating.w + 0.5);
  vec3 c = vec3(0.0);
  for (int k = 1; k <= PK_GRATING_ORDERS; k++) {
    if (float(k) > m.grating.y + 0.5) break;
    float centre = m.grating.x * u / float(k);
    float sigma = m.grating.x * PK_GRATING_SPREAD / float(k);
    if (centre + 2.0 * sigma < 380.0 || centre - 2.0 * sigma > 780.0) continue;
    c += pk_bandPull(pk_gratingBand(centre, sigma), m.grating.z, target);
  }
  return lobe * c;
}

// matte under a glow and a hazy lamp
vec3 halo_lamp_1(Surf s) {
  vec3 lp = lamp_1_toSheet(u_lamp_1_at);
  vec3 da = lp - lamp_1_toSheet(u_lamp_1_aim);
  float ref2 = max(dot(da, da), 1e-4);
  float intensity = ref2 / max(normalize(da).z, 0.2);
  vec3 p = vec3(s.q, s.height) - lp;
  float b = dot(s.view, p);
  float r = 0.030000 / max(uAir.y, 1e-6);
  float h = sqrt(max(dot(p, p) - b * b, 0.0) + r * r);
  float g = (1.5707963 - atan(b / h)) / h;
  return u_lamp_1_colour * (u_lamp_1_scatter * uAir.x * uAir.y * 0.079577472 * intensity * g);
}

// cloth in haze, camera
vec3 horizonDirOf(vec3 dir) {
  vec3 p = dir - dot(dir, uUp) * uUp;
  float l = length(p);
  if (l >= PK_HORIZON_EPS) return p / l;
  vec3 axis = abs(uUp.x) < 0.9 ? vec3(1.0, 0.0, 0.0) : vec3(0.0, 1.0, 0.0);
  return normalize(cross(uUp, axis));
}

// lamp casting
vec3 lamp_0_toSheet(vec3 p) {
  vec2 sc = uSheetSize / min(uSheetSize.x, uSheetSize.y);
  return vec3((p.x - 0.5) * sc.x, (0.5 - p.y) * sc.y, p.z);
}

// paper with a lamp behind; matte under a glow and a hazy lamp
vec3 lamp_1_toSheet(vec3 p) {
  vec2 sc = uSheetSize / min(uSheetSize.x, uSheetSize.y);
  return vec3((p.x - 0.5) * sc.x, (0.5 - p.y) * sc.y, p.z);
}

// every page
vec3 mixOklab(vec3 a, vec3 b, float t) { return _fromOklab(mix(_toOklab(a), _toOklab(b), t)); }

// exported pictures
vec3 picture_0_decode(vec3 c) {
  return mix(c / 12.92, pow((c + 0.055) / 1.055, vec3(2.4)), step(vec3(0.04045), c));
}

// matte under a glow and a hazy lamp
vec3 pkAirLight = vec3(0.0);

// pool under a sky; pool in rain, soft, in a studio, camera; pool, touched, camera; sheen in a studio; foil in a studio; matte under an artist's sky; matte under a sky, camera; cloth in haze, camera; sea under a sun and an artist's sky, camera
vec3 pkBlurGradient(float mu, float su, vec3 H, vec3 Z) {
  float a = -mu / su;
  float b = (1.0 - mu) / su;
  vec4 p = pkPhi(vec4(a, b, 0.0, 0.0));
  float mid = p.y - p.x;
  float um = mu * mid + su * (pkPdf(a) - pkPdf(b));
  return H * mid + (Z - H) * um + Z * (1.0 - p.y);
}

// key casting, bounce, gobo
vec3 pkBounce(vec3 colour, float level, vec3 l, vec3 n) {
  vec3 ground = uGround;
  float face = 0.5 * (1.0 - dot(n, uUp));
  return colour * ground * (level * max(dot(l, uUp), 0.0) * face);
}

// pool in rain, soft, in a studio, camera; pool, touched, camera; matte under a sky, camera; cloth in haze, camera; sea under a sun and an artist's sky, camera; matte, camera
vec3 pkDerivedRead(sampler2D t, vec2 uv) {
  vec4 f = pkSheetRead(t, uv);
  vec3 own = f.rgb / max(f.a, 1e-6);
  return mix(pkSheetLevel0(t, uv).rgb, own, clamp(f.a / PK_OWN_MIN, 0.0, 1.0));
}

// sea under a sun and an artist's sky, camera
vec3 pkDome(Surf s) { return dome_sun_0(s); }

// pool in rain, soft, in a studio, camera; pool, touched, camera; matte under a sky, camera; cloth in haze, camera; sea under a sun and an artist's sky, camera
vec3 pkEmit = vec3(0.0);

// cloth in haze, camera
vec3 pkHaze(vec3 col, float keep, vec3 dir) { return col * keep + pkHazeLight(dir) * (1.0 - keep); }

// cloth in haze, camera
vec3 pkHazeLight(vec3 dir) {
  return pkSurround(normalize(horizonDirOf(dir) + PK_HORIZON_LIFT * uUp));
}

// pool in rain, soft, in a studio, camera; pool, touched, camera; matte under a sky, camera; cloth in haze, camera; sea under a sun and an artist's sky, camera; matte, camera
vec3 pkRayAt(vec2 ndc) {
  vec4 a = uInvViewProj * vec4(ndc, -1.0, 1.0);
  vec4 b = uInvViewProj * vec4(ndc, 1.0, 1.0);
  return normalize(b.xyz / b.w - a.xyz / a.w);
}

// card casting; card casting, all options; key casting; key casting, bounce, gobo; lamp casting; cloth; cloth, host quality; foil; cloth in haze, camera
vec3 pkShadowLost = vec3(0.0);

// matte under an artist's sky
vec3 pkSkyAbove(vec3 w, float u) {
  vec3 s = normalize(u_artistSky_0_sunDir);
  float t = 1.0 - exp(-u / u_artistSky_0_shape.x);
  vec3 wh = w - u * uUp;
  vec3 sh = s - dot(s, uUp) * uUp;
  float a = dot(wh, sh) / max(length(wh) * length(sh), 1e-6);
  float g = acos(clamp(dot(w, s), -1.0, 1.0));
  return u_artistSky_0_zenith * t + u_artistSky_0_horizon * (1.0 - t)
    + u_artistSky_0_warm * pow(max(0.5 * (1.0 + a), 0.0), u_artistSky_0_shape.z) * exp(-u / u_artistSky_0_shape.y)
    + u_artistSky_0_sol * exp(-g / u_artistSky_0_shape.w);
}

// sea under a sun and an artist's sky, camera
vec3 pkSkyAbove(vec3 w, float u) {
  vec3 s = normalize(u_artistSky_1_sunDir);
  float t = 1.0 - exp(-u / u_artistSky_1_shape.x);
  vec3 wh = w - u * uUp;
  vec3 sh = s - dot(s, uUp) * uUp;
  float a = dot(wh, sh) / max(length(wh) * length(sh), 1e-6);
  float g = acos(clamp(dot(w, s), -1.0, 1.0));
  return u_artistSky_1_zenith * t + u_artistSky_1_horizon * (1.0 - t)
    + u_artistSky_1_warm * pow(max(0.5 * (1.0 + a), 0.0), u_artistSky_1_shape.z) * exp(-u / u_artistSky_1_shape.y)
    + u_artistSky_1_sol * exp(-g / u_artistSky_1_shape.w);
}

// pool in rain, soft, in a studio, camera; pool, touched, camera; matte under a sky, camera; cloth in haze, camera; sea under a sun and an artist's sky, camera
vec3 pkSkySeen(Surf s) { return pkSurround(-s.view); }

// pool under a sky
vec3 pkSurround(vec3 dir) {
  float u = dot(normalize(dir), uUp);
  if (u <= 0.0) return vec3(0.0);
  return mix(u_sky_0_horizon, u_sky_0_zenith, min(u, 1.0));
}

// matte under a sky, camera; cloth in haze, camera
vec3 pkSurround(vec3 dir) {
  float u = dot(normalize(dir), uUp);
  if (u <= 0.0) return vec3(0.0);
  return mix(u_sky_1_horizon, u_sky_1_zenith, min(u, 1.0));
}

// pool in rain, soft, in a studio, camera; pool, touched, camera; sheen in a studio; foil in a studio
vec3 pkSurround(vec3 dir) {
  return pkSurroundAt(vec3(0.0), dir);
}

// matte under an artist's sky; sea under a sun and an artist's sky, camera
vec3 pkSurround(vec3 dir) {
  vec3 w = normalize(dir);
  float u = dot(w, uUp);
  if (u > 0.0) return pkSkyAbove(w, u);
  float c = clamp(-u, 0.0, 1.0);
  float k = 1.0 - c;
  float F = 0.02 + 0.98 * k * k * k * k * k;
  vec3 m = w - 2.0 * u * uUp;
  return F * pkSkyAbove(m, max(-u, 1e-5));
}

// pool under a sky; matte under an artist's sky; matte under a sky, camera; cloth in haze, camera; sea under a sun and an artist's sky, camera
vec3 pkSurroundAt(vec3 p, vec3 dir) {
  return pkSurround(dir);
}

// pool in rain, soft, in a studio, camera; pool, touched, camera; foil in a studio
vec3 pkSurroundAt(vec3 p, vec3 dir) {
  vec3 w = normalize(dir);
  vec3 L = dot(w, uUp) > 0.0 ? u_studio_0_walls : vec3(0.0);
  L = mix(L, u_studio_0_col0, pkStudioPanel(p, w, u_studio_0_c0, u_studio_0_s0));
  L = mix(L, u_studio_0_col1, pkStudioPanel(p, w, u_studio_0_c1, u_studio_0_s1));
  L = mix(L, u_studio_0_col2, pkStudioPanel(p, w, u_studio_0_c2, u_studio_0_s2));
  L = mix(L, u_studio_0_col3, pkStudioPanel(p, w, u_studio_0_c3, u_studio_0_s3));
  return L;
}

// sheen in a studio
vec3 pkSurroundAt(vec3 p, vec3 dir) {
  vec3 w = normalize(dir);
  vec3 L = dot(w, uUp) > 0.0 ? u_studio_1_walls : vec3(0.0);
  L = mix(L, u_studio_1_col0, pkStudioPanel(p, w, u_studio_1_c0, u_studio_1_s0));
  L = mix(L, u_studio_1_col1, pkStudioPanel(p, w, u_studio_1_c1, u_studio_1_s1));
  L = mix(L, u_studio_1_col2, pkStudioPanel(p, w, u_studio_1_c2, u_studio_1_s2));
  L = mix(L, u_studio_1_col3, pkStudioPanel(p, w, u_studio_1_c3, u_studio_1_s3));
  return L;
}

// pool in rain, soft, in a studio, camera
vec3 pkSurroundBlur(Surf s, MatOut m) {
  vec3 n = s.n;
  vec3 v = s.view;
  vec3 t;
  vec2 sig;
  if (m.aniso <= 0.0) {
    vec3 a = abs(n.z) < 0.999 ? vec3(0.0, 0.0, 1.0) : vec3(1.0, 0.0, 0.0);
    t = normalize(cross(a, n));
    sig = vec2(inversesqrt(mix(8.0, 128.0, 1.0 - (m.blurRough < 0.0 ? m.rough : m.blurRough))));
    if (pkBlurVar.x > 0.0) {
      t = normalize(vec3(1.0, 0.0, 0.0) - n * n.x);
      sig = sqrt(pkBlurVar);
    }
  } else {
    vec3 g = vec3(m.tdir, 0.0);
    t = normalize(g - n * dot(g, n) + 1e-6);
    sig = vec2(max(m.rough * (1.0 + m.aniso), 0.02), max(m.rough * (1.0 - 0.9 * m.aniso), 0.02)) * 0.70710678;
  }
  vec3 b = cross(n, t);
  float nv = dot(n, v);
  vec3 r0 = reflect(-v, n);
  vec3 g1 = 2.0 * sig.x * (nv * t + dot(t, v) * n);
  vec3 g2 = 2.0 * sig.y * (nv * b + dot(b, v) * n);
  g1 -= r0 * dot(r0, g1);
  g2 -= r0 * dot(r0, g2);
  vec3 c = pkSchlick(m.f0, nv) * pkSurroundBlurAt(pkSurroundP(s), r0, g1, g2);
  return c;
}

// pool under a sky; pool, touched, camera; sheen in a studio; foil in a studio; matte under an artist's sky; matte under a sky, camera; cloth in haze, camera; sea under a sun and an artist's sky, camera
vec3 pkSurroundBlur(Surf s, MatOut m) {
  vec3 n = s.n;
  vec3 v = s.view;
  vec3 t;
  vec2 sig;
  if (m.aniso <= 0.0) {
    vec3 a = abs(n.z) < 0.999 ? vec3(0.0, 0.0, 1.0) : vec3(1.0, 0.0, 0.0);
    t = normalize(cross(a, n));
    sig = vec2(inversesqrt(mix(8.0, 128.0, 1.0 - (m.blurRough < 0.0 ? m.rough : m.blurRough))));
  } else {
    vec3 g = vec3(m.tdir, 0.0);
    t = normalize(g - n * dot(g, n) + 1e-6);
    sig = vec2(max(m.rough * (1.0 + m.aniso), 0.02), max(m.rough * (1.0 - 0.9 * m.aniso), 0.02)) * 0.70710678;
  }
  vec3 b = cross(n, t);
  float nv = dot(n, v);
  vec3 r0 = reflect(-v, n);
  vec3 g1 = 2.0 * sig.x * (nv * t + dot(t, v) * n);
  vec3 g2 = 2.0 * sig.y * (nv * b + dot(b, v) * n);
  g1 -= r0 * dot(r0, g1);
  g2 -= r0 * dot(r0, g2);
  vec3 c = pkSchlick(m.f0, nv) * pkSurroundBlurAt(pkSurroundP(s), r0, g1, g2);
  return c;
}

// pool under a sky
vec3 pkSurroundBlurAt(vec3 p, vec3 r0, vec3 g1, vec3 g2) {
  float mu, su;
  pkBlurUp(r0, g1, g2, mu, su);
  return pkBlurGradient(mu, su, u_sky_0_horizon, u_sky_0_zenith);
}

// matte under a sky, camera; cloth in haze, camera
vec3 pkSurroundBlurAt(vec3 p, vec3 r0, vec3 g1, vec3 g2) {
  float mu, su;
  pkBlurUp(r0, g1, g2, mu, su);
  return pkBlurGradient(mu, su, u_sky_1_horizon, u_sky_1_zenith);
}

// pool in rain, soft, in a studio, camera; pool, touched, camera; foil in a studio
vec3 pkSurroundBlurAt(vec3 p, vec3 r0, vec3 g1, vec3 g2) {
  float mu, su;
  pkBlurUp(r0, g1, g2, mu, su);
  vec3 L = u_studio_0_walls * pkPhi(mu / su);
  L += (u_studio_0_col0 - u_studio_0_walls) * pkStudioCover(p, r0, g1, g2, u_studio_0_c0, u_studio_0_s0);
  L += (u_studio_0_col1 - u_studio_0_walls) * pkStudioCover(p, r0, g1, g2, u_studio_0_c1, u_studio_0_s1);
  L += (u_studio_0_col2 - u_studio_0_walls) * pkStudioCover(p, r0, g1, g2, u_studio_0_c2, u_studio_0_s2);
  L += (u_studio_0_col3 - u_studio_0_walls) * pkStudioCover(p, r0, g1, g2, u_studio_0_c3, u_studio_0_s3);
  return L;
}

// sheen in a studio
vec3 pkSurroundBlurAt(vec3 p, vec3 r0, vec3 g1, vec3 g2) {
  float mu, su;
  pkBlurUp(r0, g1, g2, mu, su);
  vec3 L = u_studio_1_walls * pkPhi(mu / su);
  L += (u_studio_1_col0 - u_studio_1_walls) * pkStudioCover(p, r0, g1, g2, u_studio_1_c0, u_studio_1_s0);
  L += (u_studio_1_col1 - u_studio_1_walls) * pkStudioCover(p, r0, g1, g2, u_studio_1_c1, u_studio_1_s1);
  L += (u_studio_1_col2 - u_studio_1_walls) * pkStudioCover(p, r0, g1, g2, u_studio_1_c2, u_studio_1_s2);
  L += (u_studio_1_col3 - u_studio_1_walls) * pkStudioCover(p, r0, g1, g2, u_studio_1_c3, u_studio_1_s3);
  return L;
}

// matte under an artist's sky; sea under a sun and an artist's sky, camera
vec3 pkSurroundBlurAt(vec3 p, vec3 r0, vec3 g1, vec3 g2) {
  return pkSurround(r0);
}

// foil in a studio
vec3 pkSurroundBright(out vec3 dir) {
  vec3 y = vec3(0.2126, 0.7152, 0.0722);
  float best = 0.0;
  vec3 light = vec3(0.0);
  dir = uUp;
  if (u_studio_0_s0.x >= 0.0 && dot(u_studio_0_col0, y) * u_studio_0_om0 > best) { best = dot(u_studio_0_col0, y) * u_studio_0_om0; dir = normalize(u_studio_0_c0); light = u_studio_0_col0 * u_studio_0_om0; }
  if (u_studio_0_s1.x >= 0.0 && dot(u_studio_0_col1, y) * u_studio_0_om1 > best) { best = dot(u_studio_0_col1, y) * u_studio_0_om1; dir = normalize(u_studio_0_c1); light = u_studio_0_col1 * u_studio_0_om1; }
  if (u_studio_0_s2.x >= 0.0 && dot(u_studio_0_col2, y) * u_studio_0_om2 > best) { best = dot(u_studio_0_col2, y) * u_studio_0_om2; dir = normalize(u_studio_0_c2); light = u_studio_0_col2 * u_studio_0_om2; }
  if (u_studio_0_s3.x >= 0.0 && dot(u_studio_0_col3, y) * u_studio_0_om3 > best) { best = dot(u_studio_0_col3, y) * u_studio_0_om3; dir = normalize(u_studio_0_c3); light = u_studio_0_col3 * u_studio_0_om3; }
  return light;
}

// pool under a sky
vec3 pkSurroundFill(vec3 n) {
  float c = clamp(dot(n, uUp), -1.0, 1.0);
  float th = acos(c);
  float b = (2.0 / (3.0 * 3.14159265)) * ((3.14159265 - th) * c + sqrt(max(1.0 - c * c, 0.0)));
  return u_sky_0_horizon * (0.5 * (1.0 + c)) + (u_sky_0_zenith - u_sky_0_horizon) * b;
}

// matte under a sky, camera; cloth in haze, camera
vec3 pkSurroundFill(vec3 n) {
  float c = clamp(dot(n, uUp), -1.0, 1.0);
  float th = acos(c);
  float b = (2.0 / (3.0 * 3.14159265)) * ((3.14159265 - th) * c + sqrt(max(1.0 - c * c, 0.0)));
  return u_sky_1_horizon * (0.5 * (1.0 + c)) + (u_sky_1_zenith - u_sky_1_horizon) * b;
}

// pool in rain, soft, in a studio, camera; pool, touched, camera; foil in a studio
vec3 pkSurroundFill(vec3 n) {
  vec3 E = u_studio_0_walls * (0.5 * (1.0 + clamp(dot(n, uUp), -1.0, 1.0)));
  E += (u_studio_0_col0 - u_studio_0_walls) * (u_studio_0_om0 * max(dot(n, normalize(u_studio_0_c0)), 0.0) / 3.14159265);
  E += (u_studio_0_col1 - u_studio_0_walls) * (u_studio_0_om1 * max(dot(n, normalize(u_studio_0_c1)), 0.0) / 3.14159265);
  E += (u_studio_0_col2 - u_studio_0_walls) * (u_studio_0_om2 * max(dot(n, normalize(u_studio_0_c2)), 0.0) / 3.14159265);
  E += (u_studio_0_col3 - u_studio_0_walls) * (u_studio_0_om3 * max(dot(n, normalize(u_studio_0_c3)), 0.0) / 3.14159265);
  return E;
}

// sheen in a studio
vec3 pkSurroundFill(vec3 n) {
  vec3 E = u_studio_1_walls * (0.5 * (1.0 + clamp(dot(n, uUp), -1.0, 1.0)));
  E += (u_studio_1_col0 - u_studio_1_walls) * (u_studio_1_om0 * max(dot(n, normalize(u_studio_1_c0)), 0.0) / 3.14159265);
  E += (u_studio_1_col1 - u_studio_1_walls) * (u_studio_1_om1 * max(dot(n, normalize(u_studio_1_c1)), 0.0) / 3.14159265);
  E += (u_studio_1_col2 - u_studio_1_walls) * (u_studio_1_om2 * max(dot(n, normalize(u_studio_1_c2)), 0.0) / 3.14159265);
  E += (u_studio_1_col3 - u_studio_1_walls) * (u_studio_1_om3 * max(dot(n, normalize(u_studio_1_c3)), 0.0) / 3.14159265);
  return E;
}

// matte under an artist's sky; sea under a sun and an artist's sky, camera
vec3 pkSurroundFill(vec3 n) {
  vec3 tx = normalize(abs(n.z) < 0.9 ? cross(n, vec3(0.0, 0.0, 1.0)) : cross(n, vec3(1.0, 0.0, 0.0)));
  vec3 ty = cross(n, tx);
  vec3 sum = vec3(0.0);
  for (int i = 0; i < 32; i++) sum += pkSurround(tx * PK_ART_TAPS[i].x + ty * PK_ART_TAPS[i].y + n * PK_ART_TAPS[i].z);
  return sum / 32.0;
}

// pool under a sky; pool in rain, soft, in a studio, camera; pool, touched, camera; sheen in a studio; foil in a studio; matte under an artist's sky; matte under a sky, camera; cloth in haze, camera; sea under a sun and an artist's sky, camera
vec3 pkSurroundP(Surf s) { return vec3(s.q, 0.0); }

// pool in rain, soft, in a studio, camera; pool, touched, camera; matte under a sky, camera; cloth in haze, camera; sea under a sun and an artist's sky, camera
vec3 pkSurroundSpread(Surf s, MatOut m) {
  vec2 v = pkSlopeSpread;
  if (v.x + v.y <= 0.0) return pkSchlick(m.f0, dot(s.n, s.view)) * pkSurroundAt(pkSurroundP(s), reflect(-s.view, s.n));
  vec2 vd = s.view.xy / max(length(s.view.xy), 1e-6);
  float sz = sqrt(max(dot(v, vd * vd), 0.0));
  vec2 b = s.n.xy / max(s.n.z, 1e-4);
  vec3 sum = vec3(0.0);
  for (int j = 0; j < 16; j++) {
    vec3 nj = normalize(vec3(b + PK_SPREAD_TAPS[j] * sz * vd, 1.0));
    sum += pkSchlick(m.f0, dot(nj, s.view)) * pkSurroundAt(pkSurroundP(s), reflect(-s.view, nj));
  }
  return sum / 16.0;
}

// foil; film; foil in a studio
vec3 pk_bandPull(vec3 c, float amount, int target) {
  if (amount <= 0.0) return c;
  float y = dot(c, PK_SPECTRUM_Y);
  if (y <= 0.0) return vec3(0.0);
  vec3 p = pk_pull(c, amount, target);
  float yp = dot(p, PK_SPECTRUM_Y);
  return yp > 1e-6 ? p * (y / yp) : vec3(y);
}

// foil; foil in a studio
vec3 pk_gratingBand(float centre, float sigma) {
  vec3 c = vec3(0.0);
  float wsum = 0.0;
  for (int i = 0; i < PK_GRATING_TAPS; i++) {
    float x = 4.0 * float(i) / float(PK_GRATING_TAPS - 1) - 2.0;
    float w = exp(-0.5 * x * x);
    c += w * pk_spectrum(centre + x * sigma);
    wsum += w;
  }
  return c / wsum * PK_SPECTRUM_WHITE;
}

// foil; film; foil in a studio
vec3 pk_pull(vec3 c, float amount, int target) {
  float a = clamp(amount, 0.0, 1.0);
  if (a <= 0.0) return c;
  vec3 p = _toOklab(c);
  vec3 goal;
  if (target == 1) {
    goal = vec3(clamp(p.x, 0.0, 1.0), _toOklab(uGround).yz);
  } else {
    goal = _toOklab(uRamp[0]);
    float best = distance(p, goal);
    for (int i = 1; i < 5; i++) {
      vec3 q = _toOklab(uRamp[i]);
      float d = distance(p, q);
      if (d < best) { best = d; goal = q; }
    }
  }
  return _fromOklab(mix(p, goal, a));
}

// foil; film; foil in a studio
vec3 pk_spectrum(float nm) {
  if (!(nm >= 380.0 && nm <= 780.0)) return vec3(0.0);
  float x = (nm - 380.0) / 5.0;
  int i = min(int(x), 79);
  return mix(PK_SPECTRUM_LUT[i], PK_SPECTRUM_LUT[i + 1], x - float(i));
}

// every page
vec3 ramp(float t) {
  float x = clamp(t, 0.0, 1.0) * 4.0;
  int i = int(min(floor(x), 3.0));
  return mixOklab(uRamp[i], uRamp[i + 1], x - float(i));
}

// matte, all options; card casting, all options; pool, all options
vec3 screen(vec3 lit, float area, vec2 fragCoord) {
  area = clamp(area, 0.0, 1.0);
  if (area <= 0.0) return uScreenGround;
  if (area >= 1.0) return lit;
  float ca = cos(uScreenAngle), sa = sin(uScreenAngle);
  vec2 g = mat2(ca, -sa, sa, ca) * (fragCoord - 0.5 * uView) / uScreenCell;
  float r = length(g - floor(g + 0.5));
  float ink = clamp((area - _screenArea(r)) / max(_screenEdge(r), 1e-3) * uScreenCell + 0.5, 0.0, 1.0);
  return mix(uScreenGround, lit, ink);
}

// foil; foil in a studio
vec3 specColour(MatOut m, vec3 n, vec3 l, vec3 view, float lightSpec) {
  if (m.diffract > 0.0) return mix(vec3(specLobe(m, n, l, view, lightSpec)), gratingSpec(m, n, l, view, lightSpec), m.diffract);
  return vec3(specLobe(m, n, l, view, lightSpec));
}

// film
vec3 specColour(MatOut m, vec3 n, vec3 l, vec3 view, float lightSpec) {
  if (m.filmShare > 0.0) return mix(vec3(specLobe(m, n, l, view, lightSpec)), filmSpec(m, n, l, view, lightSpec), m.filmShare);
  return vec3(specLobe(m, n, l, view, lightSpec));
}

// matte; matte, all options; card casting; card casting, all options; paper lit from behind; paper with a lamp behind; key casting; key casting, bounce, gobo; lamp casting; pool; pool, all options; cloth; cloth, host quality; pool under a sky; pool in rain, soft, in a studio, camera; pool, touched, camera; sheen in a studio; matte under an artist's sky; matte, linear; matte, export; matte, tiled export; matte under a sky, camera; cloth in haze, camera; matte under a glow and a hazy lamp; burning paper and its ember; sea under a sun and an artist's sky, camera; matte, camera; exported pictures
vec3 specColour(MatOut m, vec3 n, vec3 l, vec3 view, float lightSpec) {
  return vec3(specLobe(m, n, l, view, lightSpec));
}

// every page
vec3 srgbEncode(vec3 c) {
  vec3 lo = c * 12.92;
  vec3 hi = 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055;
  return mix(lo, hi, step(vec3(0.0031308), c));
}

// pool in rain, soft, in a studio, camera; pool, touched, camera
vec3 waterRing(float x, float k, float width) {
  float e = exp(-x * x / (width * width));
  float p = -2.0 * x / (width * width);
  float s = sin(k * x);
  float c = cos(k * x);
  return e * vec3(s, k * c + p * s, 2.0 * p * k * c + (p * p - k * k - 2.0 / (width * width)) * s);
}

// the sheet under a camera
vec4 derive_m(vec2 uv) {
  float side = min(uSheetSize.x, uSheetSize.y);
  vec2 r = vec2(0.02 * side) / uSheetSize;
  float ring = 0.0;
  for (int i = 0; i < 8; i++) {
    float a = float(i) * 0.785398;
    ring += m_dh(uv + vec2(cos(a), sin(a)) * r);
  }
  float local = m_dh(uv) - ring / 8.0;
  float crest = smoothstep(0.0, 0.0012, local);
  float cavity = mix(0.72, 1.0, smoothstep(-0.0006, 0.0002, local));
  float warp = uHasDir > 0.5 ? textureLod(uDirTex, uv, 0.0).a : 1.0;
  return vec4(cavity, crest, warp, 1.0);
}

// matte, all options; card casting, all options; pool, all options; every sheet
vec4 dirEncode(vec2 d) { return vec4(d * 0.5 + 0.5, 0.0, 1.0); }

// matte; card casting; paper lit from behind; paper with a lamp behind; key casting; key casting, bounce, gobo; lamp casting; pool; cloth; cloth, host quality; foil; film; pool under a sky; pool in rain, soft, in a studio, camera; pool, touched, camera; sheen in a studio; foil in a studio; matte under an artist's sky; matte, linear; matte, export; matte, tiled export; matte under a sky, camera; cloth in haze, camera; matte under a glow and a hazy lamp; burning paper and its ember; sea under a sun and an artist's sky, camera; matte, camera; exported pictures; every field; every sheet
vec4 dirEncode(vec2 d) { return vec4(d, 0.0, 1.0); }

// the field burn
vec4 field(vec2 uv, vec2 q) {
  float e = (1.0 - burnPast(q)) * pkBurnBand;
  float px = pkBurnTear > 0.0 ? e / max(fwidth(e), 1e-6) : e * min(uRes.x, uRes.y);
  return vec4(0.0, clamp(px + 0.5, 0.0, 1.0), 0.0, -1.0);
}

// the field wood
vec4 field(vec2 uv, vec2 q) {
  float rings = uWood.x, figure = uWood.y, pores = uWood.z;
  vec2 seed = vec2(hash11(uSeed * 1.37), hash11(uSeed * 2.91 + 5.0));
  float w = 1.0 / rings;
  float across = fract(uv.x) * 2.0;
  float b = floor(across);
  float bx = (across - b) / 2.0;
  float k = b * 17.0 + uSeed * 3.71;
  float pith = (0.5 + 0.22 * (2.0 * hash11(k + 0.13) - 1.0)) / 2.0;
  float d = mix(0.25, 0.5, hash11(k + 0.29));
  float m = floor(figure * mix(2.0, 4.0, hash11(k + 0.47)) + 0.5);
  m *= hash11(k + 0.61) < 0.5 ? -1.0 : 1.0;
  float ecc = 0.15 * (2.0 * hash11(k + 0.83) - 1.0);
  float x = bx - pith - woodPithWander(uv.y, k);
  float rho = (sqrt(x * x + d * d) + ecc * x) / w;
  vec2 wn = woodNoise1(rho / 1.6, k * 0.37 + 11.0);
  float year = rho + 0.43200000000000005 * wn.x;
  float yearSlope = 1.0 + 0.27 * wn.y;
  float r = year + m * woodClimb(uv.y, k);
  float fw = fwidth(r);
  float fade = smoothstep(0.3, 0.5, fw);
  float t = fract(r);
  float e = clamp(0.001 * yearSlope / w, 0.12, 0.65);
  float soft = max(0.02, fw);
  float band = smoothstep(0.0, soft, t) * (1.0 - smoothstep(e, e + soft, t));
  float eb = mix(band, e, fade);
  vec2 sn = woodNoise1(year / 3.0, k * 0.53 + 29.0);
  float strength = 0.75 + 0.5 * sn.x;
  vec2 bc = vec2(2.0);
  float blotch = pkTileFbm(uv * bc, bc, 3, seed + 7.7) * 0.5 + 0.5;
  vec2 sc = vec2(40.0, 3.0);
  float streak = pkTileNoise(uv * sc, sc, seed + 11.3) * 0.5 + 0.5;
  vec2 pc = vec2(300.0, 100.0);
  float thr = 0.75 - 0.75 * pores * uDetail;
  float px = max(fwidth(uv.x), 1e-6);
  float ci = floor(uv.x * pc.x), rj = pkWrap(floor(uv.y * pc.y), pc.y);
  float pore = 0.0;
  for (int j = -1; j <= 1; j++) {
    float cj = ci + float(j);
    float c = (cj + 0.5 + 0.5 * (hash11(pkWrap(cj, pc.x) * 1.913 + rj * 0.173 + uSeed * 0.59) - 0.5)) / pc.x;
    float pn = pkTileNoise(vec2(c, uv.y) * pc, pc, seed + 19.9);
    pore += smoothstep(thr, thr + 0.12, pn) * woodLineCover(uv.x, c, 0.0004833333333333333, px);
  }
  pore = min(pore, 1.0) * eb;
  vec2 fc = vec2(192.0, 12.0);
  float fibre = pkTileNoise(uv * fc, fc, seed + 23.1);
  float ink = 0.32 * eb * strength + 0.4 * pore + 0.07 * blotch + 0.05 * streak + uDetail * 0.04 * fibre;
  float h = 0.0001 * (1.0 - eb) - 0.0005 * pore + uDetail * 0.0001 * fibre;
  return vec4(h, 1.0, clamp(ink, 0.0, 1.0), 0.0);
}

// the field twill
vec4 field(vec2 uv, vec2 q) {
  float side = min(uRes.x, uRes.y);
  float a = hash11(uSeed * 0.53) * PI;
  vec2 p = mat2(cos(a), sin(a), -sin(a), cos(a)) * q;
  vec2 off = vec2(hash11(uSeed + 3.0), hash11(uSeed + 9.0)) * 100.0;
  float drift = uTime * 0.03;
  float drape = snoise(p * vec2(0.9, 2.3) + off + vec2(drift, -0.5 * drift)) * 0.7 + snoise(p * vec2(2.1, 4.4) - off - vec2(0.4 * drift, drift)) * 0.3;
  vec2 r = twillRelief(q, uWales, uAngle, side, uDetail);
  return vec4(uScale * 0.035 * drape + r.x + r.y, 1.0, 0.0, 0.0);
}

// the field brushed
vec4 field(vec2 uv, vec2 q) {
  float strokes = uBrush.x;
  vec2 seed = vec2(hash11(uSeed * 1.37), hash11(uSeed * 2.91 + 5.0));
  vec2 ab = uBrush.y > 0.5 ? uv.yx : uv;
  float a = ab.x, b = ab.y;
  vec2 wc = vec2(12.0, 6.0);
  float wander = pkTileNoise(vec2(a, b) * wc, wc, seed + 3.1);
  float phase = strokes * a + 0.6 * wander;
  float fw = fwidth(phase);
  float fade1 = 1.0 - smoothstep(0.35, 0.5, fw);
  float fade3 = 1.0 - smoothstep(0.35, 0.5, 3.0 * fw);
  vec2 ac = vec2(25.0, 5.0);
  float amp = 0.2 + (1.0 - 0.2) * (pkTileNoise(vec2(a, b) * ac, ac, seed + 9.7) * 0.5 + 0.5);
  float ph3 = hash11(uSeed * 0.77 + 2.0);
  float ridge = fade1 * sin(6.2831853 * phase) + 0.25 * fade3 * sin(6.2831853 * (3.0 * phase + ph3));
  float h = 0.00004 * amp * ridge;
  vec2 gc = vec2(160.0, 4.0);
  float ghost = pkTileNoise(vec2(a, b) * gc, gc, seed + 13.3) * 0.5 + 0.5;
  vec2 fc = vec2(480.0, 12.0);
  float fibre = pkTileNoise(vec2(a, b) * fc, fc, seed + 17.9);
  float ink = 1.0 - 0.1 * ghost - uDetail * 0.04 * (fibre * 0.5 + 0.5);
  return vec4(h, 1.0, clamp(ink, 0.0, 1.0), 0.0);
}

// the field water
vec4 field(vec2 uv, vec2 q) {
  return vec4(waterSurface(q, uTime, uSeed, uWaves, uSpeed, uDepth, uDetail).h, 1.0, 0.0, 0.0);
}

// the field sheet
vec4 field(vec2 uv, vec2 q) {
  vec2 off = vec2(hash11(uSeed), hash11(uSeed + 7.0)) * 100.0;
  float drift = uTime * 0.05;
  vec2 p = q * 1.4 + off;
  float macro = snoise(p + vec2(drift, -0.6 * drift)) * 0.65 + snoise(p * 2.3 - vec2(0.4 * drift, drift)) * 0.35;
  float micro = fbm(q * 180.0 + off, 2);
  return vec4(uWarp * 0.04 * macro + uDetail * 0.0004 * micro, 1.0, 0.0, 0.0);
}

// the field page edges
vec4 field(vec2 uv, vec2 q) {
  vec2 seed = vec2(hash11(uSeed * 1.37), hash11(uSeed * 2.91 + 5.0));
  float n = uPages.x;
  float fwY = fwidth(uv.y);
  float fade = smoothstep(0.35, 0.5, fwY * n);
  float span = 1.0 * fwY + fade / n;
  vec4 avg = vec4(0.0);
  for (int i = 0; i < 8; i++) avg += pageLeaf(uv.x, uv.y + ((float(i) + 0.5) / 8.0 - 0.5) * span, n, seed);
  avg /= 8.0;
  float cover = avg.z;
  float prof = avg.y;
  float fibreFade = 1.0 - smoothstep(0.35, 0.5, max(fwidth(uv.x), fwY) * 1200.0);
  float fibre = pkTileNoise(uv * 1200.0, vec2(1200.0), seed + 9.0) * uDetail * 0.0003 * fibreFade;
  float h = avg.x + fibre * prof;
  float ink = clamp(0.5 * (0.5 * avg.w + 0.5 * (1.0 - cover)), 0.0, 1.0);
  return vec4(h, 1.0, ink, 0.0);
}

// the field weave, fine
vec4 field(vec2 uv, vec2 q) {
  vec2 seed = vec2(hash11(uSeed * 1.37), hash11(uSeed * 2.91 + 5.0));
  float n = uWeave.x;
  vec2 warp = weaveThread(uv.x, uv.y, n, 0.0, seed, 1.0);
  vec2 weft = weaveThread(uv.y, uv.x, n, 5.0, seed, -1.0);
  float h = 0.0055 * max(warp.x, weft.x);
  float tone = warp.x >= weft.x ? warp.y : weft.y;
  return vec4(h, 1.0, clamp(0.5 * tone, 0.0, 1.0), 0.0);
}

// the field weave, wool
vec4 field(vec2 uv, vec2 q) {
  vec2 seed = vec2(hash11(uSeed * 1.37), hash11(uSeed * 2.91 + 5.0));
  float n = uWeave.x;
  vec2 warp = weaveYarn(uv.x, uv.y, n, 0.0, seed, 1.0);
  vec2 weft = weaveYarn(uv.y, uv.x, n, 5.0, seed, -1.0);
  float h = 0.00546875 * max(warp.x, weft.x);
  float zw = max(fwidth(uv.x), fwidth(uv.y)) * 512.0;
  float fz = pkTileNoise(uv * 512.0, vec2(512.0), seed + 11.0) * 0.5 + 0.5;
  h += uDetail * 0.0003125 * fz * (1.0 - smoothstep(0.35, 0.5, zw));
  vec2 jit = vec2(pkTileNoise(uv * 512.0, vec2(512.0), seed + 21.0), pkTileNoise(uv * 512.0, vec2(512.0), seed + 23.0));
  vec2 cu = uv + 0.001328125 * jit;
  vec2 cWarp = weaveYarn(cu.x, cu.y, n, 0.0, seed, 1.0);
  vec2 cWeft = weaveYarn(cu.y, cu.x, n, 5.0, seed, -1.0);
  bool onWarp = cWarp.x >= cWeft.x;
  float ink = onWarp ? cWarp.y : cWeft.y;
  float slot = onWarp ? weaveWarpSlot(pkWrap(floor(cu.x * n), n)) : weaveWeftSlot(pkWrap(floor(cu.y * n), n));
  return vec4(h, 1.0, clamp(ink, 0.0, 1.0), slot);
}

// the field plaster
vec4 field(vec2 uv, vec2 q) {
  vec2 seed = vec2(hash11(uSeed * 1.37), hash11(uSeed * 2.91 + 5.0));
  vec2 lc = vec2(uPlaster.x);
  vec2 tc = vec2(6.0);
  vec2 sc = vec2(uPlaster.y);
  float lump = pkTileFbm(uv * lc, lc, 3, seed + 3.1);
  float tf = pkTileFbm(uv * tc, tc, 2, seed + 9.7);
  float pm = smoothstep(-0.05, 0.1, tf);
  vec2 gc = vec2(1500.0);
  float fw = max(fwidth(uv.x), fwidth(uv.y)) * 1500.0;
  float grain = pkTileNoise(uv * gc, gc, seed + 13.3) * (1.0 - smoothstep(0.35, 0.5, fw));
  vec2 sp = uv * sc;
  vec2 c0 = floor(sp);
  float ridge = 0.0;
  for (int j = -1; j <= 1; j++) {
    for (int i = -1; i <= 1; i++) {
      vec2 cell = c0 + vec2(float(i), float(j));
      vec2 w = pkWrap(cell, sc);
      vec2 r1 = hash22(w + seed * 157.0 + 11.0);
      vec2 r2 = hash22(w + seed * 157.0 + 37.0);
      vec2 centre = cell + 0.5 + (r1 - 0.5) * 2.0 * 0.5;
      float ang = 3.14159265 * r2.x;
      vec2 d = vec2(cos(ang), sin(ang));
      vec2 p = sp - centre;
      float a = dot(p, d);
      float b = dot(p, vec2(-d.y, d.x));
      float e = (a - 0.8) / 0.12;
      float side = 1.0 - smoothstep(0.5 - 0.15, 0.5, abs(b));
      float k = exp(-e * e) * side * (0.4 + (1.0 - 0.4) * r2.y);
      ridge = max(ridge, k);
    }
  }
  float h = 0.00055 * ridge + 0.0033 * lump * (1.0 - 0.75 * pm) + 0.0002 * pm + uDetail * 0.0002 * grain;
  float mot = 0.0;
  for (int m = 0; m < 3; m++) {
    vec2 mc = vec2(m == 0 ? 3.0 : (m == 1 ? 9.0 : 27.0));
    float share = m == 0 ? 0.5 : (m == 1 ? 0.3 : 0.2);
    mot += share * (pkTileNoise(uv * mc, mc, seed + 17.9 + float(m) * 5.3) * 0.5 + 0.5);
  }
  float ink = 0.55 * mot;
  return vec4(h, 1.0, clamp(ink, 0.0, 1.0), 0.0);
}

// the field a page's own shape
vec4 field(vec2 uv, vec2 q) { return vec4(uv, q); } vec2 fieldDir(vec2 uv, vec2 q) { return q; } float fieldParam(vec2 uv, vec2 q) { return uv.x; } vec2 fieldRest(vec2 uv, vec2 q) { return uv; }

// the field page edges
vec4 pageLeaf(float x, float y, float n, vec2 seed) {
  float t = fract(y * n);
  float id = pkWrap(floor(y * n), n);
  float rGap = hash21(vec2(id, 1.0) + seed * 157.0);
  float rLift = hash21(vec2(id, 2.0) + seed * 157.0);
  float rTone = hash21(vec2(id, 3.0) + seed * 157.0);
  float gap = 0.12 + 0.28 * rGap;
  float body = 1.0 - gap;
  float u = t / body;
  float prof = u <= 1.0 ? 1.0 - pow(abs(2.0 * u - 1.0), 2.0) : 0.0;
  float along = pkTileNoise(vec2(x * 6.0, id * 0.37 + 3.1), vec2(6.0, n), seed);
  float lift = 0.0045 * (0.35 + (1.0 - 0.35) * rLift) * (1.0 + 0.25 * along);
  return vec4(lift * prof, prof, smoothstep(0.0, 0.2, prof), rTone);
}

// cloth in haze, camera
vec4 paper_0_drawn(float side) {
  mat2 foot = pkFootprint();
  vec4 w;
  for (int i = 0; i < 3; i++) {
    float a = hash11(uSeed * 0.71 + float(i) * 3.17) * 3.14159;
    w[i] = min(pkDrawnOn(1.0 / (0.21 * side), foot, vec2(sin(a), cos(a))), pkDrawnOn(1.0 / (0.035 * side), foot, vec2(cos(a), -sin(a))));
  }
  w.w = pkDrawnRound(1.0 / (0.45 * side), foot);
  return w;
}

// every page; every field; every sheet
vec4 paramEncode(float p) { return vec4(0.0, 0.0, clamp(p, 0.0, 1.0), 1.0); }

// matte, linear
vec4 pkLinearOut(vec3 c, float a) {
  c = vec3(_cut(c.r), _cut(c.g), _cut(c.b));
  for (int k = 0; k < 3; k++) if (c[k] > 65504.0 && !isinf(c[k])) c[k] = 65504.0;
  return vec4(c, clamp(a, 0.0, 1.0));
}

// pool under a sky; pool in rain, soft, in a studio, camera; pool, touched, camera; sheen in a studio; foil in a studio; matte under an artist's sky; matte under a sky, camera; cloth in haze, camera; sea under a sun and an artist's sky, camera
vec4 pkPhi(vec4 x) {
  vec4 z = abs(x) * 0.70710678;
  vec4 t = 1.0 / (1.0 + 0.3275911 * z);
  vec4 y = 1.0 - ((((1.061405429 * t - 1.453152027) * t + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * exp(-z * z);
  return 0.5 + 0.5 * sign(x) * y;
}

// pool in rain, soft, in a studio, camera; pool, touched, camera; matte under a sky, camera; cloth in haze, camera; sea under a sun and an artist's sky, camera; matte, camera
vec4 pkSheetLevel0(sampler2D t, vec2 uv) { return textureLod(t, uv, 0.0); }

// pool in rain, soft, in a studio, camera; pool, touched, camera; matte under a sky, camera; cloth in haze, camera; sea under a sun and an artist's sky, camera; matte, camera
vec4 pkSheetRead(sampler2D t, vec2 uv) { return textureGrad(t, uv, pkSheetGx, pkSheetGy); }

// card casting; card casting, all options; key casting; key casting, bounce, gobo; cloth; cloth, host quality; foil; cloth in haze, camera
vec4 ray_key_0(Surf s) { return vec4(normalize(u_key_0_rayDir), 1e3); }

// lamp casting
vec4 ray_lamp_0(Surf s) {
  vec3 d = lamp_0_toSheet(u_lamp_0_rayAt) - vec3(s.q, s.height);
  return vec4(normalize(d), length(d.xy));
}

// matte, all options; card casting, all options; pool, all options; every sheet
vec4 restEncode(vec2 off) { return vec4(_restBytes(off.x), _restBytes(off.y)); }

// matte; card casting; paper lit from behind; paper with a lamp behind; key casting; key casting, bounce, gobo; lamp casting; pool; cloth; cloth, host quality; foil; film; pool under a sky; pool in rain, soft, in a studio, camera; pool, touched, camera; sheen in a studio; foil in a studio; matte under an artist's sky; matte, linear; matte, export; matte, tiled export; matte under a sky, camera; cloth in haze, camera; matte under a glow and a hazy lamp; burning paper and its ember; sea under a sun and an artist's sky, camera; matte, camera; exported pictures; every field; every sheet
vec4 restEncode(vec2 off) { return vec4(off, 0.0, 1.0); }

// matte; card casting; paper lit from behind; paper with a lamp behind; key casting; key casting, bounce, gobo; lamp casting; pool; cloth; cloth, host quality; foil; film; pool under a sky; pool in rain, soft, in a studio, camera; pool, touched, camera; sheen in a studio; foil in a studio; matte under an artist's sky; matte, linear; matte, export; matte, tiled export; matte under a sky, camera; cloth in haze, camera; matte under a glow and a hazy lamp; burning paper and its ember; sea under a sun and an artist's sky, camera; matte, camera; exported pictures; every field; every sheet
vec4 sheetDecode(vec4 e) { return e; }

// matte, all options; card casting, all options; pool, all options; every sheet
vec4 sheetDecode(vec4 e) { return vec4((e.x - 0.5) * 0.125, e.y, e.z, floor(e.w * 4.0 + 0.5) - 1.0); }

// every field; every sheet
vec4 sheetEncode(vec4 v) { return v; }

// every sheet
vec4 sheetEncode(vec4 v) { return vec4(v.x * 8.0 + 0.5 + _sheetDither() / 255.0, v.y, v.z, (v.w + 1.0) / 4.0); }

// the field halftone
void main() {
  float d = length(vLocal);
  float ink = clamp(vR + 0.5 - d, 0.0, 1.0);
  if (ink <= 0.0) discard;
  float dome = sqrt(max(1.0 - (d * d) / max(vR * vR, 1e-4), 0.0));
  o = sheetEncode(vec4(uFilm * dome, 1.0, ink, -1.0));
}

// the field reaction diffusion
void main() {
  ivec2 p = ivec2(gl_FragCoord.xy);
  vec2 c = S(p);
  vec2 lap = -c
    + 0.2 * (S(p + ivec2(1, 0)) + S(p - ivec2(1, 0)) + S(p + ivec2(0, 1)) + S(p - ivec2(0, 1)))
    + 0.05 * (S(p + ivec2(1, 1)) + S(p + ivec2(-1, 1)) + S(p + ivec2(1, -1)) + S(p + ivec2(-1, -1)));
  vec2 uv = (vec2(p) + 0.5) / float(NN);
  const float TAU = 6.28318531;
  float gf = 0.6 * sin(TAU * dot(uv, uFreqF.xy) + uPhase.x) + 0.4 * sin(TAU * dot(uv, uFreqF.zw) + uPhase.y);
  float gk = 0.6 * sin(TAU * dot(uv, uFreqK.xy) + uPhase.z) + 0.4 * sin(TAU * dot(uv, uFreqK.zw) + uPhase.w);
  float f = uFK.x + uAmp.x * gf;
  float k = uFK.y + uAmp.y * gk;
  float a = c.x, b = c.y;
  float r = a * b * b;
  a += 1.0 * lap.x - r + f * (1.0 - a);
  b += 0.5 * lap.y + r - (k + f) * b;
  o = vec4(clamp(a, 0.0, 1.0), clamp(b, 0.0, 1.0), 0.0, 1.0);
}

// every sheet
void main() {
  ivec2 p = ivec2(gl_FragCoord.xy);
  vec4 f = sheetDecode(texelFetch(uField, p, 0));
  float cov = uMask.y > 0.5 ? f.y : 1.0;
  vec4 a = sheetDecode(texelFetch(uPrev, p, 0));
  a.x += uMask.x * f.x;
  a.y *= mix(1.0, f.y, uMask.y);
  a.z = max(a.z, uMask.z * f.z);
  if (uMask.w > 0.5 && cov > 0.5 && f.w > -0.5) a.w = f.w;
  o = sheetEncode(a);
}

// every sheet
void main() {
  ivec2 p = ivec2(gl_FragCoord.xy);
  vec4 f = sheetDecode(texelFetch(uField, p, 0));
  float cov = uMask.y > 0.5 ? f.y : 1.0;
  vec4 prevTexel = texelFetch(uPrevDir, p, 0);
  vec4 fieldTexel = texelFetch(uFieldDir, p, 0);
  vec2 prev = dirDecode(prevTexel);
  vec2 fd = dirDecode(fieldTexel);
  vec4 e = dirEncode(uWritesDir > 0.5 && cov > 0.5 && dot(fd, fd) > 0.25 ? fd : prev);
  e.z = uWritesParam > 0.5 && cov > 0.5 && fieldTexel.a > 0.5 ? paramDecode(fieldTexel) : paramDecode(prevTexel);
  o = e;
}

// the field halftone
void main() {
  vec2 cell = vec2(float((gl_VertexID / 6) % uN), float((gl_VertexID / 6) / uN)) - 0.5 * float(uN - 1);
  float ca = cos(uAngle), sa = sin(uAngle);
  vec2 c = 0.5 * uRes + mat2(ca, sa, -sa, ca) * (cell * uCell);
  vec2 uv = c / uRes;
  float r = 0.0;
  if (all(greaterThan(c, vec2(-uCell))) && all(lessThan(c, uRes + uCell))) {
    vec3 s = texture(uSrc, vec2(clamp(uv.x, 0.0, 1.0), 1.0 - clamp(uv.y, 0.0, 1.0))).rgb;
    float tone = 1.0 - dot(s, vec3(0.2126, 0.7152, 0.0722));
    r = uCell * sqrt(clamp(tone * uGrow, 0.0, 1.0) / 3.14159265);
  }
  float half_ = r > 0.1 ? r + 1.0 : 0.0;
  vec2 local = CORNER[gl_VertexID % 6] * half_;
  vLocal = local;
  vR = r;
  gl_Position = vec4((c + local) / uRes * 2.0 - 1.0, 0.0, 1.0);
}

// the field sheet; the field twill; the field weave, fine; the field weave, wool; the field wood; the field brushed; the field plaster; the field page edges; the field reaction diffusion; the field water; the field burn; the field a page's own shape; every sheet
void main() {
  vec2 p = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2));
  vUv = p;
  gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0);
}

// cloth in haze, camera
void main() {
  vec2 px = K / uSheetSize;
  float side = min(uSheetSize.x, uSheetSize.y);
  vec2 sheetUv = vUv;
  PkHit hit = pkCameraHit();
  if (hit.sky < 0.5) sheetUv = hit.q * side / uSheetSize + 0.5;
  pkSheetFoot(pkFootNow, side / uSheetSize);
  vec4 e = pkSheetRead(uSheet, sheetUv), e0 = pkSheetLevel0(uSheet, sheetUv);
  vec4 c = sheetDecode(e);
  c.w = sheetDecode(e0).w;
  vec2 st = max(px, max(abs(pkSheetGx), abs(pkSheetGy)));
  vec4 ex1 = pkSheetRead(uSheet, sheetUv + vec2(st.x, 0.0)), ex0 = pkSheetRead(uSheet, sheetUv - vec2(st.x, 0.0));
  vec4 ey1 = pkSheetRead(uSheet, sheetUv + vec2(0.0, st.y)), ey0 = pkSheetRead(uSheet, sheetUv - vec2(0.0, st.y));
  float dx = (sheetDecode(ex1).x - sheetDecode(ex0).x) * side / (2.0 * st.x * uSheetSize.x);
  float dy = (sheetDecode(ey1).x - sheetDecode(ey0).x) * side / (2.0 * st.y * uSheetSize.y);
  vec4 sd = abs(vec4(ex1.w, ex0.w, ey1.w, ey0.w) - e0.w);
  if (max(max(abs(e.w - e0.w), max(sd.x, sd.y)), max(sd.z, sd.w)) > PK_SLOT_MIXED) {
    dx = (sheetDecode(pkSheetLevel0(uSheet, sheetUv + vec2(px.x, 0.0))).x - sheetDecode(pkSheetLevel0(uSheet, sheetUv - vec2(px.x, 0.0))).x) * side * 0.5 / K;
    dy = (sheetDecode(pkSheetLevel0(uSheet, sheetUv + vec2(0.0, px.y))).x - sheetDecode(pkSheetLevel0(uSheet, sheetUv - vec2(0.0, px.y))).x) * side * 0.5 / K;
  }
  Surf s;
  s.uv = sheetUv;
  s.q = (sheetUv - 0.5) * uSheetSize / side;
  s.px = vUv * uView;
  s.n = normalize(vec3(-dx, -dy, 1.0));
  s.view = vec3(0.0, 0.0, 1.0);
  s.view = -hit.dir;
  s.dist = hit.dist;
  s.foot = hit.foot;
  s.sky = hit.sky;
  s.height = c.x;
  s.coverage = clamp(c.y, 0.0, 1.0);
  if (s.sky > 0.5 || any(lessThan(sheetUv, vec2(0.0))) || any(greaterThan(sheetUv, vec2(1.0)))) s.coverage = 0.0;
  s.ink = c.z * uInkOn;
  s.slot = c.w;
  vec4 de = uHasParam > 0.5 ? pkSheetRead(uDirTex, sheetUv) : vec4(0.0);
  vec2 dd = uHasDir > 0.5 ? dirDecode(de) : vec2(1.0, 0.0);
  s.dirLen = min(length(dd), 1.0);
  s.dir = normalize(dd + 1e-6);
  s.param = uHasParam > 0.5 ? paramDecode(de) : 0.0;
  s.restUv = sheetUv + restDecode(texture(uRestTex, sheetUv)) / uSheetSize;
  s.rest = (s.restUv - 0.5) * uSheetSize / side;
  MatOut m;
  int slot = int(c.w + 0.5);
  if (slot == 1) m = mat_denim_1(s); else m = mat_paper_0(s);
  s.n = m.n;
  LightSum L;
  L.diffuse = vec3(0.0);
  L.spec = vec3(0.0);
  bool meets = s.sky < 0.5;
  if (meets) {
  { LightSum k = light_key_0(s, m); float v = shadowMarch(s, ray_key_0(s), u_key_0_soft);
  L.diffuse += k.diffuse * v; pkShadowLost += k.diffuse * (1.0 - v);
  L.spec += k.spec * v; }
  { LightSum k = light_sky_1(s, m); L.diffuse += k.diffuse; L.spec += k.spec; }
  }
  if (s.sky > 0.5) pkShadowLost = vec3(0.0);
  if (s.sky > 0.5) pkEmit = vec3(0.0);
  if (s.sky > 0.5) {
    s.coverage = 1.0;
    L.diffuse = vec3(0.0);
    L.spec = vec3(0.0);
    pkEmit = pkSkySeen(s);
  }
  vec3 col = m.albedo * L.diffuse + L.spec;
  vec3 w709 = vec3(0.2126, 0.7152, 0.0722);
  float kept = dot(L.diffuse, w709);
  float whole = kept + dot(pkShadowLost, w709);
  col = mix(uGround * (whole > 0.0 ? kept / whole : 1.0), col, s.coverage);
  col += pkEmit;
  if (s.sky < 0.5) col = pkHaze(col, pkHazeKeep(s.dist), hit.dir);
  o = vec4(finish(col, pkFrag()), 1.0);
}

// matte under a sky, camera
void main() {
  vec2 px = K / uSheetSize;
  float side = min(uSheetSize.x, uSheetSize.y);
  vec2 sheetUv = vUv;
  PkHit hit = pkCameraHit();
  if (hit.sky < 0.5) sheetUv = hit.q * side / uSheetSize + 0.5;
  pkSheetFoot(pkFootNow, side / uSheetSize);
  vec4 e = pkSheetRead(uSheet, sheetUv), e0 = pkSheetLevel0(uSheet, sheetUv);
  vec4 c = sheetDecode(e);
  c.w = sheetDecode(e0).w;
  vec2 st = max(px, max(abs(pkSheetGx), abs(pkSheetGy)));
  vec4 ex1 = pkSheetRead(uSheet, sheetUv + vec2(st.x, 0.0)), ex0 = pkSheetRead(uSheet, sheetUv - vec2(st.x, 0.0));
  vec4 ey1 = pkSheetRead(uSheet, sheetUv + vec2(0.0, st.y)), ey0 = pkSheetRead(uSheet, sheetUv - vec2(0.0, st.y));
  float dx = (sheetDecode(ex1).x - sheetDecode(ex0).x) * side / (2.0 * st.x * uSheetSize.x);
  float dy = (sheetDecode(ey1).x - sheetDecode(ey0).x) * side / (2.0 * st.y * uSheetSize.y);
  vec4 sd = abs(vec4(ex1.w, ex0.w, ey1.w, ey0.w) - e0.w);
  if (max(max(abs(e.w - e0.w), max(sd.x, sd.y)), max(sd.z, sd.w)) > PK_SLOT_MIXED) {
    dx = (sheetDecode(pkSheetLevel0(uSheet, sheetUv + vec2(px.x, 0.0))).x - sheetDecode(pkSheetLevel0(uSheet, sheetUv - vec2(px.x, 0.0))).x) * side * 0.5 / K;
    dy = (sheetDecode(pkSheetLevel0(uSheet, sheetUv + vec2(0.0, px.y))).x - sheetDecode(pkSheetLevel0(uSheet, sheetUv - vec2(0.0, px.y))).x) * side * 0.5 / K;
  }
  Surf s;
  s.uv = sheetUv;
  s.q = (sheetUv - 0.5) * uSheetSize / side;
  s.px = vUv * uView;
  s.n = normalize(vec3(-dx, -dy, 1.0));
  s.view = vec3(0.0, 0.0, 1.0);
  s.view = -hit.dir;
  s.dist = hit.dist;
  s.foot = hit.foot;
  s.sky = hit.sky;
  s.height = c.x;
  s.coverage = clamp(c.y, 0.0, 1.0);
  if (s.sky > 0.5 || any(lessThan(sheetUv, vec2(0.0))) || any(greaterThan(sheetUv, vec2(1.0)))) s.coverage = 0.0;
  s.ink = c.z * uInkOn;
  s.slot = c.w;
  vec4 de = uHasParam > 0.5 ? pkSheetRead(uDirTex, sheetUv) : vec4(0.0);
  vec2 dd = uHasDir > 0.5 ? dirDecode(de) : vec2(1.0, 0.0);
  s.dirLen = min(length(dd), 1.0);
  s.dir = normalize(dd + 1e-6);
  s.param = uHasParam > 0.5 ? paramDecode(de) : 0.0;
  s.restUv = sheetUv;
  s.rest = s.q;
  MatOut m;
  int slot = int(c.w + 0.5);
  m = mat_matte_0(s);
  s.n = m.n;
  LightSum L;
  L.diffuse = vec3(0.0);
  L.spec = vec3(0.0);
  bool meets = s.sky < 0.5;
  if (meets) {
  { LightSum k = light_key_0(s, m); L.diffuse += k.diffuse; L.spec += k.spec; }
  { LightSum k = light_sky_1(s, m); L.diffuse += k.diffuse; L.spec += k.spec; }
  }
  if (s.sky > 0.5) pkEmit = vec3(0.0);
  if (s.sky > 0.5) {
    s.coverage = 1.0;
    L.diffuse = vec3(0.0);
    L.spec = vec3(0.0);
    pkEmit = pkSkySeen(s);
  }
  vec3 col = m.albedo * L.diffuse + L.spec;
  col = mix(uGround, col, s.coverage);
  col += pkEmit;
  o = vec4(finish(col, pkFrag()), 1.0);
}

// matte, camera
void main() {
  vec2 px = K / uSheetSize;
  float side = min(uSheetSize.x, uSheetSize.y);
  vec2 sheetUv = vUv;
  PkHit hit = pkCameraHit();
  if (hit.sky < 0.5) sheetUv = hit.q * side / uSheetSize + 0.5;
  pkSheetFoot(pkFootNow, side / uSheetSize);
  vec4 e = pkSheetRead(uSheet, sheetUv), e0 = pkSheetLevel0(uSheet, sheetUv);
  vec4 c = sheetDecode(e);
  c.w = sheetDecode(e0).w;
  vec2 st = max(px, max(abs(pkSheetGx), abs(pkSheetGy)));
  vec4 ex1 = pkSheetRead(uSheet, sheetUv + vec2(st.x, 0.0)), ex0 = pkSheetRead(uSheet, sheetUv - vec2(st.x, 0.0));
  vec4 ey1 = pkSheetRead(uSheet, sheetUv + vec2(0.0, st.y)), ey0 = pkSheetRead(uSheet, sheetUv - vec2(0.0, st.y));
  float dx = (sheetDecode(ex1).x - sheetDecode(ex0).x) * side / (2.0 * st.x * uSheetSize.x);
  float dy = (sheetDecode(ey1).x - sheetDecode(ey0).x) * side / (2.0 * st.y * uSheetSize.y);
  vec4 sd = abs(vec4(ex1.w, ex0.w, ey1.w, ey0.w) - e0.w);
  if (max(max(abs(e.w - e0.w), max(sd.x, sd.y)), max(sd.z, sd.w)) > PK_SLOT_MIXED) {
    dx = (sheetDecode(pkSheetLevel0(uSheet, sheetUv + vec2(px.x, 0.0))).x - sheetDecode(pkSheetLevel0(uSheet, sheetUv - vec2(px.x, 0.0))).x) * side * 0.5 / K;
    dy = (sheetDecode(pkSheetLevel0(uSheet, sheetUv + vec2(0.0, px.y))).x - sheetDecode(pkSheetLevel0(uSheet, sheetUv - vec2(0.0, px.y))).x) * side * 0.5 / K;
  }
  Surf s;
  s.uv = sheetUv;
  s.q = (sheetUv - 0.5) * uSheetSize / side;
  s.px = vUv * uView;
  s.n = normalize(vec3(-dx, -dy, 1.0));
  s.view = vec3(0.0, 0.0, 1.0);
  s.view = -hit.dir;
  s.dist = hit.dist;
  s.foot = hit.foot;
  s.sky = hit.sky;
  s.height = c.x;
  s.coverage = clamp(c.y, 0.0, 1.0);
  if (s.sky > 0.5 || any(lessThan(sheetUv, vec2(0.0))) || any(greaterThan(sheetUv, vec2(1.0)))) s.coverage = 0.0;
  s.ink = c.z * uInkOn;
  s.slot = c.w;
  vec4 de = uHasParam > 0.5 ? pkSheetRead(uDirTex, sheetUv) : vec4(0.0);
  vec2 dd = uHasDir > 0.5 ? dirDecode(de) : vec2(1.0, 0.0);
  s.dirLen = min(length(dd), 1.0);
  s.dir = normalize(dd + 1e-6);
  s.param = uHasParam > 0.5 ? paramDecode(de) : 0.0;
  s.restUv = sheetUv;
  s.rest = s.q;
  MatOut m;
  int slot = int(c.w + 0.5);
  m = mat_matte_0(s);
  s.n = m.n;
  LightSum L;
  L.diffuse = vec3(0.0);
  L.spec = vec3(0.0);
  bool meets = s.sky < 0.5;
  if (meets) {
  { LightSum k = light_key_0(s, m); L.diffuse += k.diffuse; L.spec += k.spec; }
  }
  vec3 col = m.albedo * L.diffuse + L.spec;
  col = mix(uGround, col, s.coverage);
  o = vec4(finish(col, pkFrag()), 1.0);
}

// pool in rain, soft, in a studio, camera; pool, touched, camera
void main() {
  vec2 px = K / uSheetSize;
  float side = min(uSheetSize.x, uSheetSize.y);
  vec2 sheetUv = vUv;
  PkHit hit = pkCameraHit();
  if (hit.sky < 0.5) sheetUv = hit.q * side / uSheetSize + 0.5;
  pkSheetFoot(pkFootNow, side / uSheetSize);
  vec4 e = pkSheetRead(uSheet, sheetUv), e0 = pkSheetLevel0(uSheet, sheetUv);
  vec4 c = sheetDecode(e);
  c.w = sheetDecode(e0).w;
  vec2 st = max(px, max(abs(pkSheetGx), abs(pkSheetGy)));
  vec4 ex1 = pkSheetRead(uSheet, sheetUv + vec2(st.x, 0.0)), ex0 = pkSheetRead(uSheet, sheetUv - vec2(st.x, 0.0));
  vec4 ey1 = pkSheetRead(uSheet, sheetUv + vec2(0.0, st.y)), ey0 = pkSheetRead(uSheet, sheetUv - vec2(0.0, st.y));
  float dx = (sheetDecode(ex1).x - sheetDecode(ex0).x) * side / (2.0 * st.x * uSheetSize.x);
  float dy = (sheetDecode(ey1).x - sheetDecode(ey0).x) * side / (2.0 * st.y * uSheetSize.y);
  vec4 sd = abs(vec4(ex1.w, ex0.w, ey1.w, ey0.w) - e0.w);
  if (max(max(abs(e.w - e0.w), max(sd.x, sd.y)), max(sd.z, sd.w)) > PK_SLOT_MIXED) {
    dx = (sheetDecode(pkSheetLevel0(uSheet, sheetUv + vec2(px.x, 0.0))).x - sheetDecode(pkSheetLevel0(uSheet, sheetUv - vec2(px.x, 0.0))).x) * side * 0.5 / K;
    dy = (sheetDecode(pkSheetLevel0(uSheet, sheetUv + vec2(0.0, px.y))).x - sheetDecode(pkSheetLevel0(uSheet, sheetUv - vec2(0.0, px.y))).x) * side * 0.5 / K;
  }
  Surf s;
  s.uv = sheetUv;
  s.q = (sheetUv - 0.5) * uSheetSize / side;
  s.px = vUv * uView;
  s.n = normalize(vec3(-dx, -dy, 1.0));
  s.view = vec3(0.0, 0.0, 1.0);
  s.view = -hit.dir;
  s.dist = hit.dist;
  s.foot = hit.foot;
  s.sky = hit.sky;
  s.height = c.x;
  s.coverage = clamp(c.y, 0.0, 1.0);
  if (s.sky > 0.5 || any(lessThan(sheetUv, vec2(0.0))) || any(greaterThan(sheetUv, vec2(1.0)))) s.coverage = 0.0;
  s.ink = c.z * uInkOn;
  s.slot = c.w;
  vec4 de = uHasParam > 0.5 ? pkSheetRead(uDirTex, sheetUv) : vec4(0.0);
  vec2 dd = uHasDir > 0.5 ? dirDecode(de) : vec2(1.0, 0.0);
  s.dirLen = min(length(dd), 1.0);
  s.dir = normalize(dd + 1e-6);
  s.param = uHasParam > 0.5 ? paramDecode(de) : 0.0;
  s.restUv = sheetUv;
  s.rest = s.q;
  MatOut m;
  int slot = int(c.w + 0.5);
  m = mat_water_0(s);
  s.n = m.n;
  LightSum L;
  L.diffuse = vec3(0.0);
  L.spec = vec3(0.0);
  bool meets = s.sky < 0.5;
  if (meets) {
  { LightSum k = light_studio_0(s, m); L.diffuse += k.diffuse; L.spec += k.spec; }
  }
  if (s.sky > 0.5) pkEmit = vec3(0.0);
  if (s.sky > 0.5) {
    s.coverage = 1.0;
    L.diffuse = vec3(0.0);
    L.spec = vec3(0.0);
    pkEmit = pkSkySeen(s);
  }
  vec3 col = m.albedo * L.diffuse + L.spec;
  col = mix(uGround, col, s.coverage);
  col += pkEmit;
  o = vec4(finish(col, pkFrag()), 1.0);
}

// sea under a sun and an artist's sky, camera
void main() {
  vec2 px = K / uSheetSize;
  float side = min(uSheetSize.x, uSheetSize.y);
  vec2 sheetUv = vUv;
  PkHit hit = pkCameraHit();
  if (hit.sky < 0.5) sheetUv = hit.q * side / uSheetSize + 0.5;
  pkSheetFoot(pkFootNow, side / uSheetSize);
  vec4 e = pkSheetRead(uSheet, sheetUv), e0 = pkSheetLevel0(uSheet, sheetUv);
  vec4 c = sheetDecode(e);
  c.w = sheetDecode(e0).w;
  vec2 st = max(px, max(abs(pkSheetGx), abs(pkSheetGy)));
  vec4 ex1 = pkSheetRead(uSheet, sheetUv + vec2(st.x, 0.0)), ex0 = pkSheetRead(uSheet, sheetUv - vec2(st.x, 0.0));
  vec4 ey1 = pkSheetRead(uSheet, sheetUv + vec2(0.0, st.y)), ey0 = pkSheetRead(uSheet, sheetUv - vec2(0.0, st.y));
  float dx = (sheetDecode(ex1).x - sheetDecode(ex0).x) * side / (2.0 * st.x * uSheetSize.x);
  float dy = (sheetDecode(ey1).x - sheetDecode(ey0).x) * side / (2.0 * st.y * uSheetSize.y);
  vec4 sd = abs(vec4(ex1.w, ex0.w, ey1.w, ey0.w) - e0.w);
  if (max(max(abs(e.w - e0.w), max(sd.x, sd.y)), max(sd.z, sd.w)) > PK_SLOT_MIXED) {
    dx = (sheetDecode(pkSheetLevel0(uSheet, sheetUv + vec2(px.x, 0.0))).x - sheetDecode(pkSheetLevel0(uSheet, sheetUv - vec2(px.x, 0.0))).x) * side * 0.5 / K;
    dy = (sheetDecode(pkSheetLevel0(uSheet, sheetUv + vec2(0.0, px.y))).x - sheetDecode(pkSheetLevel0(uSheet, sheetUv - vec2(0.0, px.y))).x) * side * 0.5 / K;
  }
  Surf s;
  s.uv = sheetUv;
  s.q = (sheetUv - 0.5) * uSheetSize / side;
  s.px = vUv * uView;
  s.n = normalize(vec3(-dx, -dy, 1.0));
  s.view = vec3(0.0, 0.0, 1.0);
  s.view = -hit.dir;
  s.dist = hit.dist;
  s.foot = hit.foot;
  s.sky = hit.sky;
  s.height = c.x;
  s.coverage = clamp(c.y, 0.0, 1.0);
  if (s.sky > 0.5) s.coverage = 0.0;
  s.ink = c.z * uInkOn;
  s.slot = c.w;
  vec4 de = uHasParam > 0.5 ? pkSheetRead(uDirTex, sheetUv) : vec4(0.0);
  vec2 dd = uHasDir > 0.5 ? dirDecode(de) : vec2(1.0, 0.0);
  s.dirLen = min(length(dd), 1.0);
  s.dir = normalize(dd + 1e-6);
  s.param = uHasParam > 0.5 ? paramDecode(de) : 0.0;
  s.restUv = sheetUv;
  s.rest = s.q;
  MatOut m;
  int slot = int(c.w + 0.5);
  m = mat_water_0(s);
  s.n = m.n;
  LightSum L;
  L.diffuse = vec3(0.0);
  L.spec = vec3(0.0);
  bool meets = s.sky < 0.5;
  if (meets) {
  { LightSum k = light_sun_0(s, m); L.diffuse += k.diffuse; L.spec += k.spec; }
  { LightSum k = light_artistSky_1(s, m); L.diffuse += k.diffuse; L.spec += k.spec; }
  }
  if (s.sky > 0.5) pkEmit = vec3(0.0);
  if (s.sky > 0.5) {
    s.coverage = 1.0;
    L.diffuse = vec3(0.0);
    L.spec = vec3(0.0);
    pkEmit = pkSkySeen(s);
  }
  if (s.sky > 0.5) pkEmit += pkDome(s);
  vec3 col = m.albedo * L.diffuse + L.spec;
  col = mix(uGround, col, s.coverage);
  col += pkEmit;
  o = vec4(finish(col, pkFrag()), 1.0);
}

// cloth; cloth, host quality
void main() {
  vec2 px = K / uSheetSize;
  float side = min(uSheetSize.x, uSheetSize.y);
  vec2 sheetUv = vUv;
  vec4 c = sheetDecode(texture(uSheet, sheetUv));
  float dx = (heightAt(sheetUv + vec2(px.x, 0.0)) - heightAt(sheetUv - vec2(px.x, 0.0))) * side * 0.5 / K;
  float dy = (heightAt(sheetUv + vec2(0.0, px.y)) - heightAt(sheetUv - vec2(0.0, px.y))) * side * 0.5 / K;
  Surf s;
  s.uv = sheetUv;
  s.q = (sheetUv - 0.5) * uSheetSize / side;
  s.px = vUv * uView;
  s.n = normalize(vec3(-dx, -dy, 1.0));
  s.view = vec3(0.0, 0.0, 1.0);
  s.height = c.x;
  s.coverage = clamp(c.y, 0.0, 1.0);
  s.ink = c.z * uInkOn;
  s.slot = c.w;
  vec2 dd = uHasDir > 0.5 ? dirDecode(texture(uDirTex, sheetUv)) : vec2(1.0, 0.0);
  s.dirLen = min(length(dd), 1.0);
  s.dir = normalize(dd + 1e-6);
  s.param = uHasParam > 0.5 ? paramDecode(texture(uDirTex, sheetUv)) : 0.0;
  s.restUv = sheetUv + restDecode(texture(uRestTex, sheetUv)) / uSheetSize;
  s.rest = (s.restUv - 0.5) * uSheetSize / side;
  MatOut m;
  int slot = int(c.w + 0.5);
  if (slot == 1) m = mat_denim_1(s); else if (slot == 2) m = mat_sheen_2(s); else if (slot == 3) m = mat_glass_3(s); else m = mat_paper_0(s);
  s.n = m.n;
  LightSum L;
  L.diffuse = vec3(0.0);
  L.spec = vec3(0.0);
  { LightSum k = light_key_0(s, m); float v = shadowMarch(s, ray_key_0(s), u_key_0_soft);
  L.diffuse += k.diffuse * v; pkShadowLost += k.diffuse * (1.0 - v);
  L.spec += k.spec * v; }
  { LightSum k = light_ambient_1(s, m); L.diffuse += k.diffuse; L.spec += k.spec; }
  vec3 col = m.albedo * L.diffuse + L.spec;
  vec3 w709 = vec3(0.2126, 0.7152, 0.0722);
  float kept = dot(L.diffuse, w709);
  float whole = kept + dot(pkShadowLost, w709);
  col = mix(uGround * (whole > 0.0 ? kept / whole : 1.0), col, s.coverage);
  o = vec4(finish(col, pkFrag()), 1.0);
}

// card casting, all options
void main() {
  vec2 px = K / uSheetSize;
  float side = min(uSheetSize.x, uSheetSize.y);
  vec2 sheetUv = vUv;
  vec4 c = sheetDecode(texture(uSheet, sheetUv));
  float dx = (heightAt(sheetUv + vec2(px.x, 0.0)) - heightAt(sheetUv - vec2(px.x, 0.0))) * side * 0.5 / K;
  float dy = (heightAt(sheetUv + vec2(0.0, px.y)) - heightAt(sheetUv - vec2(0.0, px.y))) * side * 0.5 / K;
  Surf s;
  s.uv = sheetUv;
  s.q = (sheetUv - 0.5) * uSheetSize / side;
  s.px = vUv * uView;
  s.n = normalize(vec3(-dx, -dy, 1.0));
  s.view = vec3(0.0, 0.0, 1.0);
  s.height = c.x;
  s.coverage = clamp(c.y, 0.0, 1.0);
  s.ink = c.z * uInkOn;
  s.slot = c.w;
  vec2 dd = uHasDir > 0.5 ? dirDecode(texture(uDirTex, sheetUv)) : vec2(1.0, 0.0);
  s.dirLen = min(length(dd), 1.0);
  s.dir = normalize(dd + 1e-6);
  s.param = uHasParam > 0.5 ? paramDecode(texture(uDirTex, sheetUv)) : 0.0;
  s.restUv = sheetUv + restDecode(texture(uRestTex, sheetUv)) / uSheetSize;
  s.rest = (s.restUv - 0.5) * uSheetSize / side;
  MatOut m;
  int slot = int(c.w + 0.5);
  if (slot == 1) m = mat_paper_1(s); else m = mat_matte_0(s);
  m.n = uTilt * m.n;
  s.n = m.n;
  LightSum L;
  L.diffuse = vec3(0.0);
  L.spec = vec3(0.0);
  { LightSum k = light_key_0(s, m); float v = shadowMarch(s, ray_key_0(s), u_key_0_soft);
  L.diffuse += k.diffuse * v; pkShadowLost += k.diffuse * (1.0 - v);
  L.spec += k.spec * v; }
  { LightSum k = light_ambient_1(s, m); L.diffuse += k.diffuse; L.spec += k.spec; }
  vec3 col = m.albedo * L.diffuse + L.spec;
  vec3 w709 = vec3(0.2126, 0.7152, 0.0722);
  float kept = dot(L.diffuse, w709);
  float whole = kept + dot(pkShadowLost, w709);
  col = mix(uGround * (whole > 0.0 ? kept / whole : 1.0), col, s.coverage);
  vec3 scr = screen(col, screenArea(screenLuma(col)), pkFrag());
  float onScreen = uScreenSlots[clamp(slot, 0, 3)] * (1.0 - clamp(s.ink, 0.0, 1.0));
  col = onScreen >= 1.0 ? scr : onScreen > 0.0 ? mix(col, scr, onScreen) : col;
  o = vec4(finish(col, pkFrag()), 1.0);
}

// matte, all options
void main() {
  vec2 px = K / uSheetSize;
  float side = min(uSheetSize.x, uSheetSize.y);
  vec2 sheetUv = vUv;
  vec4 c = sheetDecode(texture(uSheet, sheetUv));
  float dx = (heightAt(sheetUv + vec2(px.x, 0.0)) - heightAt(sheetUv - vec2(px.x, 0.0))) * side * 0.5 / K;
  float dy = (heightAt(sheetUv + vec2(0.0, px.y)) - heightAt(sheetUv - vec2(0.0, px.y))) * side * 0.5 / K;
  Surf s;
  s.uv = sheetUv;
  s.q = (sheetUv - 0.5) * uSheetSize / side;
  s.px = vUv * uView;
  s.n = normalize(vec3(-dx, -dy, 1.0));
  s.view = vec3(0.0, 0.0, 1.0);
  s.height = c.x;
  s.coverage = clamp(c.y, 0.0, 1.0);
  s.ink = c.z * uInkOn;
  s.slot = c.w;
  vec2 dd = uHasDir > 0.5 ? dirDecode(texture(uDirTex, sheetUv)) : vec2(1.0, 0.0);
  s.dirLen = min(length(dd), 1.0);
  s.dir = normalize(dd + 1e-6);
  s.param = uHasParam > 0.5 ? paramDecode(texture(uDirTex, sheetUv)) : 0.0;
  s.restUv = sheetUv + restDecode(texture(uRestTex, sheetUv)) / uSheetSize;
  s.rest = (s.restUv - 0.5) * uSheetSize / side;
  MatOut m;
  int slot = int(c.w + 0.5);
  m = mat_matte_0(s);
  m.n = uTilt * m.n;
  s.n = m.n;
  LightSum L;
  L.diffuse = vec3(0.0);
  L.spec = vec3(0.0);
  { LightSum k = light_key_0(s, m); L.diffuse += k.diffuse; L.spec += k.spec; }
  { LightSum k = light_ambient_1(s, m); L.diffuse += k.diffuse; L.spec += k.spec; }
  vec3 col = m.albedo * L.diffuse + L.spec;
  col = mix(uGround, col, s.coverage);
  vec3 scr = screen(col, screenArea(screenLuma(col)), pkFrag());
  float onScreen = uScreenSlots[clamp(slot, 0, 3)] * (1.0 - clamp(s.ink, 0.0, 1.0));
  col = onScreen >= 1.0 ? scr : onScreen > 0.0 ? mix(col, scr, onScreen) : col;
  o = vec4(finish(col, pkFrag()), 1.0);
}

// pool, all options
void main() {
  vec2 px = K / uSheetSize;
  float side = min(uSheetSize.x, uSheetSize.y);
  vec2 sheetUv = vUv;
  vec4 c = sheetDecode(texture(uSheet, sheetUv));
  float dx = (heightAt(sheetUv + vec2(px.x, 0.0)) - heightAt(sheetUv - vec2(px.x, 0.0))) * side * 0.5 / K;
  float dy = (heightAt(sheetUv + vec2(0.0, px.y)) - heightAt(sheetUv - vec2(0.0, px.y))) * side * 0.5 / K;
  Surf s;
  s.uv = sheetUv;
  s.q = (sheetUv - 0.5) * uSheetSize / side;
  s.px = vUv * uView;
  s.n = normalize(vec3(-dx, -dy, 1.0));
  s.view = vec3(0.0, 0.0, 1.0);
  s.height = c.x;
  s.coverage = clamp(c.y, 0.0, 1.0);
  s.ink = c.z * uInkOn;
  s.slot = c.w;
  vec2 dd = uHasDir > 0.5 ? dirDecode(texture(uDirTex, sheetUv)) : vec2(1.0, 0.0);
  s.dirLen = min(length(dd), 1.0);
  s.dir = normalize(dd + 1e-6);
  s.param = uHasParam > 0.5 ? paramDecode(texture(uDirTex, sheetUv)) : 0.0;
  s.restUv = sheetUv + restDecode(texture(uRestTex, sheetUv)) / uSheetSize;
  s.rest = (s.restUv - 0.5) * uSheetSize / side;
  MatOut m;
  int slot = int(c.w + 0.5);
  m = mat_water_0(s);
  m.n = uTilt * m.n;
  s.n = m.n;
  LightSum L;
  L.diffuse = vec3(0.0);
  L.spec = vec3(0.0);
  { LightSum k = light_throughWater_0(s, m); L.diffuse += k.diffuse; L.spec += k.spec; }
  { LightSum k = light_ambient_1(s, m); L.diffuse += k.diffuse; L.spec += k.spec; }
  vec3 col = m.albedo * L.diffuse + L.spec;
  col = mix(uGround, col, s.coverage);
  vec3 scr = screen(col, screenArea(screenLuma(col)), pkFrag());
  float onScreen = uScreenSlots[clamp(slot, 0, 3)] * (1.0 - clamp(s.ink, 0.0, 1.0));
  col = onScreen >= 1.0 ? scr : onScreen > 0.0 ? mix(col, scr, onScreen) : col;
  o = vec4(finish(col, pkFrag()), 1.0);
}

// pool under a sky
void main() {
  vec2 px = K / uSheetSize;
  float side = min(uSheetSize.x, uSheetSize.y);
  vec2 sheetUv = vUv;
  vec4 c = sheetDecode(texture(uSheet, sheetUv));
  float dx = (heightAt(sheetUv + vec2(px.x, 0.0)) - heightAt(sheetUv - vec2(px.x, 0.0))) * side * 0.5 / K;
  float dy = (heightAt(sheetUv + vec2(0.0, px.y)) - heightAt(sheetUv - vec2(0.0, px.y))) * side * 0.5 / K;
  Surf s;
  s.uv = sheetUv;
  s.q = (sheetUv - 0.5) * uSheetSize / side;
  s.px = vUv * uView;
  s.n = normalize(vec3(-dx, -dy, 1.0));
  s.view = vec3(0.0, 0.0, 1.0);
  s.height = c.x;
  s.coverage = clamp(c.y, 0.0, 1.0);
  s.ink = c.z * uInkOn;
  s.slot = c.w;
  vec2 dd = uHasDir > 0.5 ? dirDecode(texture(uDirTex, sheetUv)) : vec2(1.0, 0.0);
  s.dirLen = min(length(dd), 1.0);
  s.dir = normalize(dd + 1e-6);
  s.param = uHasParam > 0.5 ? paramDecode(texture(uDirTex, sheetUv)) : 0.0;
  s.restUv = sheetUv;
  s.rest = s.q;
  MatOut m;
  int slot = int(c.w + 0.5);
  if (slot == 1) m = mat_matte_1(s); else m = mat_water_0(s);
  s.n = m.n;
  LightSum L;
  L.diffuse = vec3(0.0);
  L.spec = vec3(0.0);
  { LightSum k = light_sky_0(s, m); L.diffuse += k.diffuse; L.spec += k.spec; }
  { LightSum k = light_ambient_1(s, m); L.diffuse += k.diffuse; L.spec += k.spec; }
  vec3 col = m.albedo * L.diffuse + L.spec;
  col = mix(uGround, col, s.coverage);
  o = vec4(finish(col, pkFrag()), 1.0);
}

// card casting
void main() {
  vec2 px = K / uSheetSize;
  float side = min(uSheetSize.x, uSheetSize.y);
  vec2 sheetUv = vUv;
  vec4 c = sheetDecode(texture(uSheet, sheetUv));
  float dx = (heightAt(sheetUv + vec2(px.x, 0.0)) - heightAt(sheetUv - vec2(px.x, 0.0))) * side * 0.5 / K;
  float dy = (heightAt(sheetUv + vec2(0.0, px.y)) - heightAt(sheetUv - vec2(0.0, px.y))) * side * 0.5 / K;
  Surf s;
  s.uv = sheetUv;
  s.q = (sheetUv - 0.5) * uSheetSize / side;
  s.px = vUv * uView;
  s.n = normalize(vec3(-dx, -dy, 1.0));
  s.view = vec3(0.0, 0.0, 1.0);
  s.height = c.x;
  s.coverage = clamp(c.y, 0.0, 1.0);
  s.ink = c.z * uInkOn;
  s.slot = c.w;
  vec2 dd = uHasDir > 0.5 ? dirDecode(texture(uDirTex, sheetUv)) : vec2(1.0, 0.0);
  s.dirLen = min(length(dd), 1.0);
  s.dir = normalize(dd + 1e-6);
  s.param = uHasParam > 0.5 ? paramDecode(texture(uDirTex, sheetUv)) : 0.0;
  s.restUv = sheetUv;
  s.rest = s.q;
  MatOut m;
  int slot = int(c.w + 0.5);
  if (slot == 1) m = mat_paper_1(s); else m = mat_matte_0(s);
  s.n = m.n;
  LightSum L;
  L.diffuse = vec3(0.0);
  L.spec = vec3(0.0);
  { LightSum k = light_key_0(s, m); float v = shadowMarch(s, ray_key_0(s), u_key_0_soft);
  L.diffuse += k.diffuse * v; pkShadowLost += k.diffuse * (1.0 - v);
  L.spec += k.spec * v; }
  { LightSum k = light_ambient_1(s, m); L.diffuse += k.diffuse; L.spec += k.spec; }
  vec3 col = m.albedo * L.diffuse + L.spec;
  vec3 w709 = vec3(0.2126, 0.7152, 0.0722);
  float kept = dot(L.diffuse, w709);
  float whole = kept + dot(pkShadowLost, w709);
  col = mix(uGround * (whole > 0.0 ? kept / whole : 1.0), col, s.coverage);
  o = vec4(finish(col, pkFrag()), 1.0);
}

// film
void main() {
  vec2 px = K / uSheetSize;
  float side = min(uSheetSize.x, uSheetSize.y);
  vec2 sheetUv = vUv;
  vec4 c = sheetDecode(texture(uSheet, sheetUv));
  float dx = (heightAt(sheetUv + vec2(px.x, 0.0)) - heightAt(sheetUv - vec2(px.x, 0.0))) * side * 0.5 / K;
  float dy = (heightAt(sheetUv + vec2(0.0, px.y)) - heightAt(sheetUv - vec2(0.0, px.y))) * side * 0.5 / K;
  Surf s;
  s.uv = sheetUv;
  s.q = (sheetUv - 0.5) * uSheetSize / side;
  s.px = vUv * uView;
  s.n = normalize(vec3(-dx, -dy, 1.0));
  s.view = vec3(0.0, 0.0, 1.0);
  s.height = c.x;
  s.coverage = clamp(c.y, 0.0, 1.0);
  s.ink = c.z * uInkOn;
  s.slot = c.w;
  vec2 dd = uHasDir > 0.5 ? dirDecode(texture(uDirTex, sheetUv)) : vec2(1.0, 0.0);
  s.dirLen = min(length(dd), 1.0);
  s.dir = normalize(dd + 1e-6);
  s.param = uHasParam > 0.5 ? paramDecode(texture(uDirTex, sheetUv)) : 0.0;
  s.restUv = sheetUv;
  s.rest = s.q;
  MatOut m;
  int slot = int(c.w + 0.5);
  m = mat_film_0(s);
  s.n = m.n;
  LightSum L;
  L.diffuse = vec3(0.0);
  L.spec = vec3(0.0);
  { LightSum k = light_key_0(s, m); L.diffuse += k.diffuse; L.spec += k.spec; }
  vec3 col = m.albedo * L.diffuse + L.spec;
  col = mix(uGround, col, s.coverage);
  o = vec4(finish(col, pkFrag()), 1.0);
}

// foil
void main() {
  vec2 px = K / uSheetSize;
  float side = min(uSheetSize.x, uSheetSize.y);
  vec2 sheetUv = vUv;
  vec4 c = sheetDecode(texture(uSheet, sheetUv));
  float dx = (heightAt(sheetUv + vec2(px.x, 0.0)) - heightAt(sheetUv - vec2(px.x, 0.0))) * side * 0.5 / K;
  float dy = (heightAt(sheetUv + vec2(0.0, px.y)) - heightAt(sheetUv - vec2(0.0, px.y))) * side * 0.5 / K;
  Surf s;
  s.uv = sheetUv;
  s.q = (sheetUv - 0.5) * uSheetSize / side;
  s.px = vUv * uView;
  s.n = normalize(vec3(-dx, -dy, 1.0));
  s.view = vec3(0.0, 0.0, 1.0);
  s.height = c.x;
  s.coverage = clamp(c.y, 0.0, 1.0);
  s.ink = c.z * uInkOn;
  s.slot = c.w;
  vec2 dd = uHasDir > 0.5 ? dirDecode(texture(uDirTex, sheetUv)) : vec2(1.0, 0.0);
  s.dirLen = min(length(dd), 1.0);
  s.dir = normalize(dd + 1e-6);
  s.param = uHasParam > 0.5 ? paramDecode(texture(uDirTex, sheetUv)) : 0.0;
  s.restUv = sheetUv;
  s.rest = s.q;
  MatOut m;
  int slot = int(c.w + 0.5);
  m = mat_foil_0(s);
  s.n = m.n;
  LightSum L;
  L.diffuse = vec3(0.0);
  L.spec = vec3(0.0);
  { LightSum k = light_key_0(s, m); float v = shadowMarch(s, ray_key_0(s), u_key_0_soft);
  L.diffuse += k.diffuse * v; pkShadowLost += k.diffuse * (1.0 - v);
  L.spec += k.spec * v; }
  { LightSum k = light_ambient_1(s, m); L.diffuse += k.diffuse; L.spec += k.spec; }
  vec3 col = m.albedo * L.diffuse + L.spec;
  vec3 w709 = vec3(0.2126, 0.7152, 0.0722);
  float kept = dot(L.diffuse, w709);
  float whole = kept + dot(pkShadowLost, w709);
  col = mix(uGround * (whole > 0.0 ? kept / whole : 1.0), col, s.coverage);
  o = vec4(finish(col, pkFrag()), 1.0);
}

// foil in a studio
void main() {
  vec2 px = K / uSheetSize;
  float side = min(uSheetSize.x, uSheetSize.y);
  vec2 sheetUv = vUv;
  vec4 c = sheetDecode(texture(uSheet, sheetUv));
  float dx = (heightAt(sheetUv + vec2(px.x, 0.0)) - heightAt(sheetUv - vec2(px.x, 0.0))) * side * 0.5 / K;
  float dy = (heightAt(sheetUv + vec2(0.0, px.y)) - heightAt(sheetUv - vec2(0.0, px.y))) * side * 0.5 / K;
  Surf s;
  s.uv = sheetUv;
  s.q = (sheetUv - 0.5) * uSheetSize / side;
  s.px = vUv * uView;
  s.n = normalize(vec3(-dx, -dy, 1.0));
  s.view = vec3(0.0, 0.0, 1.0);
  s.height = c.x;
  s.coverage = clamp(c.y, 0.0, 1.0);
  s.ink = c.z * uInkOn;
  s.slot = c.w;
  vec2 dd = uHasDir > 0.5 ? dirDecode(texture(uDirTex, sheetUv)) : vec2(1.0, 0.0);
  s.dirLen = min(length(dd), 1.0);
  s.dir = normalize(dd + 1e-6);
  s.param = uHasParam > 0.5 ? paramDecode(texture(uDirTex, sheetUv)) : 0.0;
  s.restUv = sheetUv;
  s.rest = s.q;
  MatOut m;
  int slot = int(c.w + 0.5);
  m = mat_foil_0(s);
  s.n = m.n;
  LightSum L;
  L.diffuse = vec3(0.0);
  L.spec = vec3(0.0);
  { LightSum k = light_studio_0(s, m); L.diffuse += k.diffuse; L.spec += k.spec; }
  vec3 col = m.albedo * L.diffuse + L.spec;
  col = mix(uGround, col, s.coverage);
  o = vec4(finish(col, pkFrag()), 1.0);
}

// matte under an artist's sky
void main() {
  vec2 px = K / uSheetSize;
  float side = min(uSheetSize.x, uSheetSize.y);
  vec2 sheetUv = vUv;
  vec4 c = sheetDecode(texture(uSheet, sheetUv));
  float dx = (heightAt(sheetUv + vec2(px.x, 0.0)) - heightAt(sheetUv - vec2(px.x, 0.0))) * side * 0.5 / K;
  float dy = (heightAt(sheetUv + vec2(0.0, px.y)) - heightAt(sheetUv - vec2(0.0, px.y))) * side * 0.5 / K;
  Surf s;
  s.uv = sheetUv;
  s.q = (sheetUv - 0.5) * uSheetSize / side;
  s.px = vUv * uView;
  s.n = normalize(vec3(-dx, -dy, 1.0));
  s.view = vec3(0.0, 0.0, 1.0);
  s.height = c.x;
  s.coverage = clamp(c.y, 0.0, 1.0);
  s.ink = c.z * uInkOn;
  s.slot = c.w;
  vec2 dd = uHasDir > 0.5 ? dirDecode(texture(uDirTex, sheetUv)) : vec2(1.0, 0.0);
  s.dirLen = min(length(dd), 1.0);
  s.dir = normalize(dd + 1e-6);
  s.param = uHasParam > 0.5 ? paramDecode(texture(uDirTex, sheetUv)) : 0.0;
  s.restUv = sheetUv;
  s.rest = s.q;
  MatOut m;
  int slot = int(c.w + 0.5);
  m = mat_matte_0(s);
  s.n = m.n;
  LightSum L;
  L.diffuse = vec3(0.0);
  L.spec = vec3(0.0);
  { LightSum k = light_artistSky_0(s, m); L.diffuse += k.diffuse; L.spec += k.spec; }
  vec3 col = m.albedo * L.diffuse + L.spec;
  col = mix(uGround, col, s.coverage);
  o = vec4(finish(col, pkFrag()), 1.0);
}

// matte under a glow and a hazy lamp
void main() {
  vec2 px = K / uSheetSize;
  float side = min(uSheetSize.x, uSheetSize.y);
  vec2 sheetUv = vUv;
  vec4 c = sheetDecode(texture(uSheet, sheetUv));
  float dx = (heightAt(sheetUv + vec2(px.x, 0.0)) - heightAt(sheetUv - vec2(px.x, 0.0))) * side * 0.5 / K;
  float dy = (heightAt(sheetUv + vec2(0.0, px.y)) - heightAt(sheetUv - vec2(0.0, px.y))) * side * 0.5 / K;
  Surf s;
  s.uv = sheetUv;
  s.q = (sheetUv - 0.5) * uSheetSize / side;
  s.px = vUv * uView;
  s.n = normalize(vec3(-dx, -dy, 1.0));
  s.view = vec3(0.0, 0.0, 1.0);
  s.height = c.x;
  s.coverage = clamp(c.y, 0.0, 1.0);
  s.ink = c.z * uInkOn;
  s.slot = c.w;
  vec2 dd = uHasDir > 0.5 ? dirDecode(texture(uDirTex, sheetUv)) : vec2(1.0, 0.0);
  s.dirLen = min(length(dd), 1.0);
  s.dir = normalize(dd + 1e-6);
  s.param = uHasParam > 0.5 ? paramDecode(texture(uDirTex, sheetUv)) : 0.0;
  s.restUv = sheetUv;
  s.rest = s.q;
  MatOut m;
  int slot = int(c.w + 0.5);
  m = mat_matte_0(s);
  s.n = m.n;
  LightSum L;
  L.diffuse = vec3(0.0);
  L.spec = vec3(0.0);
  { LightSum k = light_glow_0(s, m); L.diffuse += k.diffuse; L.spec += k.spec; }
  { LightSum k = light_lamp_1(s, m); L.diffuse += k.diffuse; L.spec += k.spec; }
  vec3 col = m.albedo * L.diffuse + L.spec;
  col = mix(uGround, col, s.coverage);
  col += pkAirLight;
  o = vec4(finish(col, pkFrag()), 1.0);
}

// matte, linear
void main() {
  vec2 px = K / uSheetSize;
  float side = min(uSheetSize.x, uSheetSize.y);
  vec2 sheetUv = vUv;
  vec4 c = sheetDecode(texture(uSheet, sheetUv));
  float dx = (heightAt(sheetUv + vec2(px.x, 0.0)) - heightAt(sheetUv - vec2(px.x, 0.0))) * side * 0.5 / K;
  float dy = (heightAt(sheetUv + vec2(0.0, px.y)) - heightAt(sheetUv - vec2(0.0, px.y))) * side * 0.5 / K;
  Surf s;
  s.uv = sheetUv;
  s.q = (sheetUv - 0.5) * uSheetSize / side;
  s.px = vUv * uView;
  s.n = normalize(vec3(-dx, -dy, 1.0));
  s.view = vec3(0.0, 0.0, 1.0);
  s.height = c.x;
  s.coverage = clamp(c.y, 0.0, 1.0);
  s.ink = c.z * uInkOn;
  s.slot = c.w;
  vec2 dd = uHasDir > 0.5 ? dirDecode(texture(uDirTex, sheetUv)) : vec2(1.0, 0.0);
  s.dirLen = min(length(dd), 1.0);
  s.dir = normalize(dd + 1e-6);
  s.param = uHasParam > 0.5 ? paramDecode(texture(uDirTex, sheetUv)) : 0.0;
  s.restUv = sheetUv;
  s.rest = s.q;
  MatOut m;
  int slot = int(c.w + 0.5);
  m = mat_matte_0(s);
  s.n = m.n;
  LightSum L;
  L.diffuse = vec3(0.0);
  L.spec = vec3(0.0);
  { LightSum k = light_key_0(s, m); L.diffuse += k.diffuse; L.spec += k.spec; }
  vec3 col = m.albedo * L.diffuse + L.spec;
  float pkAlpha = s.coverage;
  col *= s.coverage;
  o = pkLinearOut(col, pkAlpha);
}

// matte
void main() {
  vec2 px = K / uSheetSize;
  float side = min(uSheetSize.x, uSheetSize.y);
  vec2 sheetUv = vUv;
  vec4 c = sheetDecode(texture(uSheet, sheetUv));
  float dx = (heightAt(sheetUv + vec2(px.x, 0.0)) - heightAt(sheetUv - vec2(px.x, 0.0))) * side * 0.5 / K;
  float dy = (heightAt(sheetUv + vec2(0.0, px.y)) - heightAt(sheetUv - vec2(0.0, px.y))) * side * 0.5 / K;
  Surf s;
  s.uv = sheetUv;
  s.q = (sheetUv - 0.5) * uSheetSize / side;
  s.px = vUv * uView;
  s.n = normalize(vec3(-dx, -dy, 1.0));
  s.view = vec3(0.0, 0.0, 1.0);
  s.height = c.x;
  s.coverage = clamp(c.y, 0.0, 1.0);
  s.ink = c.z * uInkOn;
  s.slot = c.w;
  vec2 dd = uHasDir > 0.5 ? dirDecode(texture(uDirTex, sheetUv)) : vec2(1.0, 0.0);
  s.dirLen = min(length(dd), 1.0);
  s.dir = normalize(dd + 1e-6);
  s.param = uHasParam > 0.5 ? paramDecode(texture(uDirTex, sheetUv)) : 0.0;
  s.restUv = sheetUv;
  s.rest = s.q;
  MatOut m;
  int slot = int(c.w + 0.5);
  m = mat_matte_0(s);
  s.n = m.n;
  LightSum L;
  L.diffuse = vec3(0.0);
  L.spec = vec3(0.0);
  { LightSum k = light_key_0(s, m); L.diffuse += k.diffuse; L.spec += k.spec; }
  { LightSum k = light_ambient_1(s, m); L.diffuse += k.diffuse; L.spec += k.spec; }
  vec3 col = m.albedo * L.diffuse + L.spec;
  col = mix(uGround, col, s.coverage);
  o = vec4(finish(col, pkFrag()), 1.0);
}

// key casting, bounce, gobo
void main() {
  vec2 px = K / uSheetSize;
  float side = min(uSheetSize.x, uSheetSize.y);
  vec2 sheetUv = vUv;
  vec4 c = sheetDecode(texture(uSheet, sheetUv));
  float dx = (heightAt(sheetUv + vec2(px.x, 0.0)) - heightAt(sheetUv - vec2(px.x, 0.0))) * side * 0.5 / K;
  float dy = (heightAt(sheetUv + vec2(0.0, px.y)) - heightAt(sheetUv - vec2(0.0, px.y))) * side * 0.5 / K;
  Surf s;
  s.uv = sheetUv;
  s.q = (sheetUv - 0.5) * uSheetSize / side;
  s.px = vUv * uView;
  s.n = normalize(vec3(-dx, -dy, 1.0));
  s.view = vec3(0.0, 0.0, 1.0);
  s.height = c.x;
  s.coverage = clamp(c.y, 0.0, 1.0);
  s.ink = c.z * uInkOn;
  s.slot = c.w;
  vec2 dd = uHasDir > 0.5 ? dirDecode(texture(uDirTex, sheetUv)) : vec2(1.0, 0.0);
  s.dirLen = min(length(dd), 1.0);
  s.dir = normalize(dd + 1e-6);
  s.param = uHasParam > 0.5 ? paramDecode(texture(uDirTex, sheetUv)) : 0.0;
  s.restUv = sheetUv;
  s.rest = s.q;
  MatOut m;
  int slot = int(c.w + 0.5);
  m = mat_matte_0(s);
  s.n = m.n;
  LightSum L;
  L.diffuse = vec3(0.0);
  L.spec = vec3(0.0);
  { LightSum k = light_key_0(s, m); float v = shadowMarch(s, ray_key_0(s), u_key_0_soft);
  L.diffuse += k.diffuse * v; pkShadowLost += k.diffuse * (1.0 - v);
  L.spec += k.spec * v;
  L.diffuse += bounce_key_0(s, m);
 }
  { LightSum k = light_ambient_1(s, m); L.diffuse += k.diffuse; L.spec += k.spec; }
  vec3 col = m.albedo * L.diffuse + L.spec;
  col = mix(uGround, col, s.coverage);
  o = vec4(finish(col, pkFrag()), 1.0);
}

// key casting
void main() {
  vec2 px = K / uSheetSize;
  float side = min(uSheetSize.x, uSheetSize.y);
  vec2 sheetUv = vUv;
  vec4 c = sheetDecode(texture(uSheet, sheetUv));
  float dx = (heightAt(sheetUv + vec2(px.x, 0.0)) - heightAt(sheetUv - vec2(px.x, 0.0))) * side * 0.5 / K;
  float dy = (heightAt(sheetUv + vec2(0.0, px.y)) - heightAt(sheetUv - vec2(0.0, px.y))) * side * 0.5 / K;
  Surf s;
  s.uv = sheetUv;
  s.q = (sheetUv - 0.5) * uSheetSize / side;
  s.px = vUv * uView;
  s.n = normalize(vec3(-dx, -dy, 1.0));
  s.view = vec3(0.0, 0.0, 1.0);
  s.height = c.x;
  s.coverage = clamp(c.y, 0.0, 1.0);
  s.ink = c.z * uInkOn;
  s.slot = c.w;
  vec2 dd = uHasDir > 0.5 ? dirDecode(texture(uDirTex, sheetUv)) : vec2(1.0, 0.0);
  s.dirLen = min(length(dd), 1.0);
  s.dir = normalize(dd + 1e-6);
  s.param = uHasParam > 0.5 ? paramDecode(texture(uDirTex, sheetUv)) : 0.0;
  s.restUv = sheetUv;
  s.rest = s.q;
  MatOut m;
  int slot = int(c.w + 0.5);
  m = mat_matte_0(s);
  s.n = m.n;
  LightSum L;
  L.diffuse = vec3(0.0);
  L.spec = vec3(0.0);
  { LightSum k = light_key_0(s, m); float v = shadowMarch(s, ray_key_0(s), u_key_0_soft);
  L.diffuse += k.diffuse * v; pkShadowLost += k.diffuse * (1.0 - v);
  L.spec += k.spec * v; }
  { LightSum k = light_ambient_1(s, m); L.diffuse += k.diffuse; L.spec += k.spec; }
  vec3 col = m.albedo * L.diffuse + L.spec;
  col = mix(uGround, col, s.coverage);
  o = vec4(finish(col, pkFrag()), 1.0);
}

// lamp casting
void main() {
  vec2 px = K / uSheetSize;
  float side = min(uSheetSize.x, uSheetSize.y);
  vec2 sheetUv = vUv;
  vec4 c = sheetDecode(texture(uSheet, sheetUv));
  float dx = (heightAt(sheetUv + vec2(px.x, 0.0)) - heightAt(sheetUv - vec2(px.x, 0.0))) * side * 0.5 / K;
  float dy = (heightAt(sheetUv + vec2(0.0, px.y)) - heightAt(sheetUv - vec2(0.0, px.y))) * side * 0.5 / K;
  Surf s;
  s.uv = sheetUv;
  s.q = (sheetUv - 0.5) * uSheetSize / side;
  s.px = vUv * uView;
  s.n = normalize(vec3(-dx, -dy, 1.0));
  s.view = vec3(0.0, 0.0, 1.0);
  s.height = c.x;
  s.coverage = clamp(c.y, 0.0, 1.0);
  s.ink = c.z * uInkOn;
  s.slot = c.w;
  vec2 dd = uHasDir > 0.5 ? dirDecode(texture(uDirTex, sheetUv)) : vec2(1.0, 0.0);
  s.dirLen = min(length(dd), 1.0);
  s.dir = normalize(dd + 1e-6);
  s.param = uHasParam > 0.5 ? paramDecode(texture(uDirTex, sheetUv)) : 0.0;
  s.restUv = sheetUv;
  s.rest = s.q;
  MatOut m;
  int slot = int(c.w + 0.5);
  m = mat_matte_0(s);
  s.n = m.n;
  LightSum L;
  L.diffuse = vec3(0.0);
  L.spec = vec3(0.0);
  { LightSum k = light_lamp_0(s, m); float v = shadowMarch(s, ray_lamp_0(s), u_lamp_0_soft);
  L.diffuse += k.diffuse * v; pkShadowLost += k.diffuse * (1.0 - v);
  L.spec += k.spec * v; }
  vec3 col = m.albedo * L.diffuse + L.spec;
  col = mix(uGround, col, s.coverage);
  o = vec4(finish(col, pkFrag()), 1.0);
}

// matte, export; matte, tiled export
void main() {
  vec2 px = K / uSheetSize;
  float side = min(uSheetSize.x, uSheetSize.y);
  vec2 sheetUv = vUv;
  vec4 c = sheetDecode(texture(uSheet, sheetUv));
  float dx = (heightAt(sheetUv + vec2(px.x, 0.0)) - heightAt(sheetUv - vec2(px.x, 0.0))) * side * 0.5 / K;
  float dy = (heightAt(sheetUv + vec2(0.0, px.y)) - heightAt(sheetUv - vec2(0.0, px.y))) * side * 0.5 / K;
  Surf s;
  s.uv = sheetUv;
  s.q = (sheetUv - 0.5) * uSheetSize / side;
  s.px = vUv * uView;
  s.n = normalize(vec3(-dx, -dy, 1.0));
  s.view = vec3(0.0, 0.0, 1.0);
  s.height = c.x;
  s.coverage = clamp(c.y, 0.0, 1.0);
  s.ink = c.z * uInkOn;
  s.slot = c.w;
  vec2 dd = uHasDir > 0.5 ? dirDecode(texture(uDirTex, sheetUv)) : vec2(1.0, 0.0);
  s.dirLen = min(length(dd), 1.0);
  s.dir = normalize(dd + 1e-6);
  s.param = uHasParam > 0.5 ? paramDecode(texture(uDirTex, sheetUv)) : 0.0;
  s.restUv = sheetUv;
  s.rest = s.q;
  MatOut m;
  int slot = int(c.w + 0.5);
  m = mat_matte_0(s);
  vec3 pkExportN = m.n;
  s.n = m.n;
  LightSum L;
  L.diffuse = vec3(0.0);
  L.spec = vec3(0.0);
  { LightSum k = light_key_0(s, m); L.diffuse += k.diffuse; L.spec += k.spec; }
  vec3 col = m.albedo * L.diffuse + L.spec;
  col = mix(uGround, col, s.coverage);
  vec4 pkLit = vec4(finish(col, pkFrag()), 1.0);
  vec3 pkEn = pkExportN;
  float pkEr = m.rough;
  vec3 pkEa = m.albedo;
  vec3 pkOut = uExportChannel == 0 ? pkEa : uExportChannel == 1 ? pkEn : vec3(pkEr);
  o = vec4(pkOut, 1.0);
}

// paper with a lamp behind
void main() {
  vec2 px = K / uSheetSize;
  float side = min(uSheetSize.x, uSheetSize.y);
  vec2 sheetUv = vUv;
  vec4 c = sheetDecode(texture(uSheet, sheetUv));
  float dx = (heightAt(sheetUv + vec2(px.x, 0.0)) - heightAt(sheetUv - vec2(px.x, 0.0))) * side * 0.5 / K;
  float dy = (heightAt(sheetUv + vec2(0.0, px.y)) - heightAt(sheetUv - vec2(0.0, px.y))) * side * 0.5 / K;
  Surf s;
  s.uv = sheetUv;
  s.q = (sheetUv - 0.5) * uSheetSize / side;
  s.px = vUv * uView;
  s.n = normalize(vec3(-dx, -dy, 1.0));
  s.view = vec3(0.0, 0.0, 1.0);
  s.height = c.x;
  s.coverage = clamp(c.y, 0.0, 1.0);
  s.ink = c.z * uInkOn;
  s.slot = c.w;
  vec2 dd = uHasDir > 0.5 ? dirDecode(texture(uDirTex, sheetUv)) : vec2(1.0, 0.0);
  s.dirLen = min(length(dd), 1.0);
  s.dir = normalize(dd + 1e-6);
  s.param = uHasParam > 0.5 ? paramDecode(texture(uDirTex, sheetUv)) : 0.0;
  s.restUv = sheetUv;
  s.rest = s.q;
  MatOut m;
  int slot = int(c.w + 0.5);
  m = mat_paper_0(s);
  s.n = m.n;
  LightSum L;
  L.diffuse = vec3(0.0);
  L.spec = vec3(0.0);
  vec3 back = vec3(0.0);
  bool opaque = s.coverage <= 0.0 || !any(greaterThan(m.transmit, vec3(0.0)));
  { LightSum k = light_key_0(s, m); L.diffuse += k.diffuse; L.spec += k.spec; }
  if (!opaque) { Surf t = s; for (int f = 0; f < FROST_TAPS; f++) { t.q = s.q + m.frost * frostTap(f); back += light_lamp_1(t, m).diffuse / float(FROST_TAPS); } }
  vec3 col = m.albedo * L.diffuse + L.spec;
  col += m.transmit * back;
  col = mix(uGround, col, s.coverage);
  o = vec4(finish(col, pkFrag(), opaque ? 0.0 : 1.0), 1.0);
}

// burning paper and its ember
void main() {
  vec2 px = K / uSheetSize;
  float side = min(uSheetSize.x, uSheetSize.y);
  vec2 sheetUv = vUv;
  vec4 c = sheetDecode(texture(uSheet, sheetUv));
  float dx = (heightAt(sheetUv + vec2(px.x, 0.0)) - heightAt(sheetUv - vec2(px.x, 0.0))) * side * 0.5 / K;
  float dy = (heightAt(sheetUv + vec2(0.0, px.y)) - heightAt(sheetUv - vec2(0.0, px.y))) * side * 0.5 / K;
  Surf s;
  s.uv = sheetUv;
  s.q = (sheetUv - 0.5) * uSheetSize / side;
  s.px = vUv * uView;
  s.n = normalize(vec3(-dx, -dy, 1.0));
  s.view = vec3(0.0, 0.0, 1.0);
  s.height = c.x;
  s.coverage = clamp(c.y, 0.0, 1.0);
  s.ink = c.z * uInkOn;
  s.slot = c.w;
  vec2 dd = uHasDir > 0.5 ? dirDecode(texture(uDirTex, sheetUv)) : vec2(1.0, 0.0);
  s.dirLen = min(length(dd), 1.0);
  s.dir = normalize(dd + 1e-6);
  s.param = uHasParam > 0.5 ? paramDecode(texture(uDirTex, sheetUv)) : 0.0;
  s.restUv = sheetUv;
  s.rest = s.q;
  MatOut m;
  int slot = int(c.w + 0.5);
  m = mat_paper_0(s);
  s.n = m.n;
  LightSum L;
  L.diffuse = vec3(0.0);
  L.spec = vec3(0.0);
  { LightSum k = light_key_0(s, m); L.diffuse += k.diffuse; L.spec += k.spec; }
  { LightSum k = light_ember_1(s, m); L.diffuse += k.diffuse; L.spec += k.spec; }
  vec3 col = m.albedo * L.diffuse + L.spec;
  col = mix(uGround, col, s.coverage);
  o = vec4(finish(col, pkFrag()), 1.0);
}

// paper lit from behind
void main() {
  vec2 px = K / uSheetSize;
  float side = min(uSheetSize.x, uSheetSize.y);
  vec2 sheetUv = vUv;
  vec4 c = sheetDecode(texture(uSheet, sheetUv));
  float dx = (heightAt(sheetUv + vec2(px.x, 0.0)) - heightAt(sheetUv - vec2(px.x, 0.0))) * side * 0.5 / K;
  float dy = (heightAt(sheetUv + vec2(0.0, px.y)) - heightAt(sheetUv - vec2(0.0, px.y))) * side * 0.5 / K;
  Surf s;
  s.uv = sheetUv;
  s.q = (sheetUv - 0.5) * uSheetSize / side;
  s.px = vUv * uView;
  s.n = normalize(vec3(-dx, -dy, 1.0));
  s.view = vec3(0.0, 0.0, 1.0);
  s.height = c.x;
  s.coverage = clamp(c.y, 0.0, 1.0);
  s.ink = c.z * uInkOn;
  s.slot = c.w;
  vec2 dd = uHasDir > 0.5 ? dirDecode(texture(uDirTex, sheetUv)) : vec2(1.0, 0.0);
  s.dirLen = min(length(dd), 1.0);
  s.dir = normalize(dd + 1e-6);
  s.param = uHasParam > 0.5 ? paramDecode(texture(uDirTex, sheetUv)) : 0.0;
  s.restUv = sheetUv;
  s.rest = s.q;
  MatOut m;
  int slot = int(c.w + 0.5);
  m = mat_paper_0(s);
  s.n = m.n;
  LightSum L;
  L.diffuse = vec3(0.0);
  L.spec = vec3(0.0);
  { LightSum k = light_key_0(s, m); L.diffuse += k.diffuse; L.spec += k.spec; }
  { LightSum k = light_key_1(s, m); L.diffuse += k.diffuse; L.spec += k.spec; }
  vec3 col = m.albedo * L.diffuse + L.spec;
  col = mix(uGround, col, s.coverage);
  o = vec4(finish(col, pkFrag()), 1.0);
}

// exported pictures
void main() {
  vec2 px = K / uSheetSize;
  float side = min(uSheetSize.x, uSheetSize.y);
  vec2 sheetUv = vUv;
  vec4 c = sheetDecode(texture(uSheet, sheetUv));
  float dx = (heightAt(sheetUv + vec2(px.x, 0.0)) - heightAt(sheetUv - vec2(px.x, 0.0))) * side * 0.5 / K;
  float dy = (heightAt(sheetUv + vec2(0.0, px.y)) - heightAt(sheetUv - vec2(0.0, px.y))) * side * 0.5 / K;
  Surf s;
  s.uv = sheetUv;
  s.q = (sheetUv - 0.5) * uSheetSize / side;
  s.px = vUv * uView;
  s.n = normalize(vec3(-dx, -dy, 1.0));
  s.view = vec3(0.0, 0.0, 1.0);
  s.height = c.x;
  s.coverage = clamp(c.y, 0.0, 1.0);
  s.ink = c.z * uInkOn;
  s.slot = c.w;
  vec2 dd = uHasDir > 0.5 ? dirDecode(texture(uDirTex, sheetUv)) : vec2(1.0, 0.0);
  s.dirLen = min(length(dd), 1.0);
  s.dir = normalize(dd + 1e-6);
  s.param = uHasParam > 0.5 ? paramDecode(texture(uDirTex, sheetUv)) : 0.0;
  s.restUv = sheetUv;
  s.rest = s.q;
  MatOut m;
  int slot = int(c.w + 0.5);
  m = mat_picture_0(s);
  s.n = m.n;
  LightSum L;
  L.diffuse = vec3(0.0);
  L.spec = vec3(0.0);
  { LightSum k = light_key_0(s, m); L.diffuse += k.diffuse; L.spec += k.spec; }
  vec3 col = m.albedo * L.diffuse + L.spec;
  col = mix(uGround, col, s.coverage);
  o = vec4(finish(col, pkFrag()), 1.0);
}

// sheen in a studio
void main() {
  vec2 px = K / uSheetSize;
  float side = min(uSheetSize.x, uSheetSize.y);
  vec2 sheetUv = vUv;
  vec4 c = sheetDecode(texture(uSheet, sheetUv));
  float dx = (heightAt(sheetUv + vec2(px.x, 0.0)) - heightAt(sheetUv - vec2(px.x, 0.0))) * side * 0.5 / K;
  float dy = (heightAt(sheetUv + vec2(0.0, px.y)) - heightAt(sheetUv - vec2(0.0, px.y))) * side * 0.5 / K;
  Surf s;
  s.uv = sheetUv;
  s.q = (sheetUv - 0.5) * uSheetSize / side;
  s.px = vUv * uView;
  s.n = normalize(vec3(-dx, -dy, 1.0));
  s.view = vec3(0.0, 0.0, 1.0);
  s.height = c.x;
  s.coverage = clamp(c.y, 0.0, 1.0);
  s.ink = c.z * uInkOn;
  s.slot = c.w;
  vec2 dd = uHasDir > 0.5 ? dirDecode(texture(uDirTex, sheetUv)) : vec2(1.0, 0.0);
  s.dirLen = min(length(dd), 1.0);
  s.dir = normalize(dd + 1e-6);
  s.param = uHasParam > 0.5 ? paramDecode(texture(uDirTex, sheetUv)) : 0.0;
  s.restUv = sheetUv;
  s.rest = s.q;
  MatOut m;
  int slot = int(c.w + 0.5);
  m = mat_sheen_0(s);
  s.n = m.n;
  LightSum L;
  L.diffuse = vec3(0.0);
  L.spec = vec3(0.0);
  { LightSum k = light_key_0(s, m); L.diffuse += k.diffuse; L.spec += k.spec; }
  { LightSum k = light_studio_1(s, m); L.diffuse += k.diffuse; L.spec += k.spec; }
  vec3 col = m.albedo * L.diffuse + L.spec;
  col = mix(uGround, col, s.coverage);
  o = vec4(finish(col, pkFrag()), 1.0);
}

// pool
void main() {
  vec2 px = K / uSheetSize;
  float side = min(uSheetSize.x, uSheetSize.y);
  vec2 sheetUv = vUv;
  vec4 c = sheetDecode(texture(uSheet, sheetUv));
  float dx = (heightAt(sheetUv + vec2(px.x, 0.0)) - heightAt(sheetUv - vec2(px.x, 0.0))) * side * 0.5 / K;
  float dy = (heightAt(sheetUv + vec2(0.0, px.y)) - heightAt(sheetUv - vec2(0.0, px.y))) * side * 0.5 / K;
  Surf s;
  s.uv = sheetUv;
  s.q = (sheetUv - 0.5) * uSheetSize / side;
  s.px = vUv * uView;
  s.n = normalize(vec3(-dx, -dy, 1.0));
  s.view = vec3(0.0, 0.0, 1.0);
  s.height = c.x;
  s.coverage = clamp(c.y, 0.0, 1.0);
  s.ink = c.z * uInkOn;
  s.slot = c.w;
  vec2 dd = uHasDir > 0.5 ? dirDecode(texture(uDirTex, sheetUv)) : vec2(1.0, 0.0);
  s.dirLen = min(length(dd), 1.0);
  s.dir = normalize(dd + 1e-6);
  s.param = uHasParam > 0.5 ? paramDecode(texture(uDirTex, sheetUv)) : 0.0;
  s.restUv = sheetUv;
  s.rest = s.q;
  MatOut m;
  int slot = int(c.w + 0.5);
  m = mat_water_0(s);
  s.n = m.n;
  LightSum L;
  L.diffuse = vec3(0.0);
  L.spec = vec3(0.0);
  { LightSum k = light_throughWater_0(s, m); L.diffuse += k.diffuse; L.spec += k.spec; }
  { LightSum k = light_ambient_1(s, m); L.diffuse += k.diffuse; L.spec += k.spec; }
  vec3 col = m.albedo * L.diffuse + L.spec;
  col = mix(uGround, col, s.coverage);
  o = vec4(finish(col, pkFrag()), 1.0);
}

// the field reaction diffusion
void main() {
  vec2 uv = (vUv - 0.5) * uCover + 0.5;
  o = sheetEncode(vec4(B(uv * float(NN)) * uScale, 1.0, 0.0, -1.0));
}

// the sheet under a camera
void main() {
  vec2 uv = gl_FragCoord.xy / uSheetSize;
  float own = pkOwn(uv);
  o = vec4(clamp(derive_m(uv).rgb, 0.0, 1.0) * own, own);
}

// the field sheet; the field twill
void main() {
  vec2 uv = vUv + restOffsetHere(uRest) / uRes + uTileShift;
  vec2 q = (uv - 0.5) * uRes / min(uRes.x, uRes.y);
  o = sheetEncode(field(uv, q));
}

// the field twill
void main() {
  vec2 uv = vUv + restOffsetHere(uRest) / uRes + uTileShift;
  vec2 q = (uv - 0.5) * uRes / min(uRes.x, uRes.y);
  vec2 d = fieldDir(uv, q);
  float l = length(d);
  o = dirEncode(l > 1.0 ? d / l : d);
}

// the field burn; the field a page's own shape
void main() {
  vec2 uv = vUv + uTileShift;
  vec2 q = (uv - 0.5) * uRes / min(uRes.x, uRes.y);
  field(uv, q);
  o = paramEncode(fieldParam(uv, q));
}

// the field a page's own shape
void main() {
  vec2 uv = vUv + uTileShift;
  vec2 q = (uv - 0.5) * uRes / min(uRes.x, uRes.y);
  if (field(uv, q).y <= 0.5) discard;
  o = restEncode((fieldRest(uv, q) - uv) * uRes);
}

// the field weave, fine; the field weave, wool; the field wood; the field brushed; the field plaster; the field page edges; the field water; the field burn; the field a page's own shape
void main() {
  vec2 uv = vUv + uTileShift;
  vec2 q = (uv - 0.5) * uRes / min(uRes.x, uRes.y);
  o = sheetEncode(field(uv, q));
}

// the field a page's own shape
void main() {
  vec2 uv = vUv + uTileShift;
  vec2 q = (uv - 0.5) * uRes / min(uRes.x, uRes.y);
  vec2 d = fieldDir(uv, q);
  float l = length(d);
  o = dirEncode(l > 1.0 ? d / l : d);
}

// the sheet under a camera
void main() {
  vec4 e = texelFetch(uDir, ivec2(gl_FragCoord.xy), 0);
  vec2 d = uHasDir > 0.5 ? dirDecode(e) : vec2(1.0, 0.0);
  e.a = smoothstep(0.7, 0.9, min(length(d), 1.0));
  o = e;
}

// every sheet
void main() { o = texelFetch(uSheet, ivec2(floor(gl_FragCoord.xy / uGrid * uSize)), 0); }

// pool under a sky; pool in rain, soft, in a studio, camera; pool, touched, camera; sheen in a studio; foil in a studio; matte under an artist's sky; matte under a sky, camera; cloth in haze, camera; sea under a sun and an artist's sky, camera
void pkBlurUp(vec3 r0, vec3 g1, vec3 g2, out float mu, out float su) {
  mu = dot(r0, uUp) * exp(-0.5 * (dot(g1, g1) + dot(g2, g2)));
  su = max(length(vec2(dot(g1, uUp), dot(g2, uUp))), 1e-6);
}

// pool in rain, soft, in a studio, camera; pool, touched, camera; matte under a sky, camera; cloth in haze, camera; sea under a sun and an artist's sky, camera; matte, camera
void pkSheetFoot(mat2 foot, vec2 toUv) {
  pkSheetGx = foot[0] * toUv * PK_FOOT_SCALE;
  pkSheetGy = foot[1] * toUv * PK_FOOT_SCALE;
}

// pool in rain, soft, in a studio, camera; pool, touched, camera; sheen in a studio; foil in a studio
void pkStudioAxes(vec3 d, out vec3 ew, out vec3 eh) {
  vec3 w = cross(uUp, d);
  if (dot(w, w) < 1e-8) w = vec3(1.0, 0.0, 0.0) - d * d.x;
  ew = normalize(w);
  eh = cross(d, ew);
}

// pool in rain, soft, in a studio, camera; pool, touched, camera
void waterDrop(inout Water w, vec2 r, float cell, float reach, float u, float strength) {
  float d = length(r);
  if (d >= reach) return;
  float k = WATER_TAU / (WATER_RING_WAVE * cell);
  float width = WATER_RING_WIDTH * cell;
  float radius = u * reach;
  float a = strength * WATER_RING_STEEP / k * smoothstep(0.0, 0.06, u) * (1.0 - u) * (1.0 - u);
  vec3 f = waterRing(d - radius, k, width) + waterRing(-d - radius, k, width) * vec3(1.0, -1.0, 1.0);
  float z = clamp((reach - d) / (0.2 * reach), 0.0, 1.0);
  float zd = -1.0 / (0.2 * reach);
  float inside = step(z, 0.9999);
  vec3 b = vec3(z * z * z * (z * (6.0 * z - 15.0) + 10.0), inside * 30.0 * z * z * (z - 1.0) * (z - 1.0) * zd, inside * 60.0 * z * (2.0 * z - 1.0) * (z - 1.0) * zd * zd);
  float h1 = a * (f.y * b.x + f.x * b.y);
  float h2 = a * (f.z * b.x + 2.0 * f.y * b.y + f.x * b.z);
  vec2 dir = d > 1e-6 ? r / d : vec2(1.0, 0.0);
  float turn = d > 1e-4 * cell ? h1 / d : h2;
  w.h += a * f.x * b.x;
  w.g += h1 * dir;
  w.hess += vec3(h2 * dir.x * dir.x + turn * dir.y * dir.y, h2 * dir.y * dir.y + turn * dir.x * dir.x, (h2 - turn) * dir.x * dir.y);
}

// pool in rain, soft, in a studio, camera
void waterRain(inout Water w, vec2 q, float t, float seed, float amount, float size, mat2 foot) {
  float cell = size;
  for (int n = 0; n < WATER_RAIN_LAYERS; n++) {
    float drawn = 1.0;
    drawn = pkDrawnRound(WATER_RING_WAVE * cell, foot);
    w.v += (1.0 - drawn * drawn) * WATER_RAIN_VAR * amount;
    if (drawn > 0.0) {
      float layer = seed * 3.17 + float(n) * 37.3;
      vec2 home = floor(q / cell);
      for (int j = -1; j <= 1; j++)
        for (int i = -1; i <= 1; i++) {
          vec2 c = home + vec2(float(i), float(j));
          float clock = t / 1.1 + waterCellHash(c, layer);
          float drop = layer + mod(floor(clock), 512.0) * 1.91;
          if (waterCellHash(c, drop + 5.3) >= amount) continue;
          vec2 r = q - (c + vec2(waterCellHash(c, drop + 11.9), waterCellHash(c, drop + 23.7))) * cell;
          waterDrop(w, r, cell, cell * mix(0.45, 1.0, waterCellHash(c, drop + 31.1)), fract(clock), drawn * mix(0.5, 1.0, waterCellHash(c, drop + 43.3)));
        }
    }
    cell *= 0.55;
  }
}

// pool, touched, camera
void waterTouch(inout Water w, vec2 q, mat2 foot) {
  for (int n = 0; n < 8; n++) {
    if (float(n) >= uWaterTouches) break;
    int i = n * 5;
    float size = uWaterTouch[i + 4];
    float drawn = 1.0;
    drawn = pkDrawnRound(WATER_RING_WAVE * size, foot);
    if (drawn > 0.0) waterDrop(w, q - vec2(uWaterTouch[i], uWaterTouch[i + 1]), size, size, uWaterTouch[i + 2], drawn * uWaterTouch[i + 3]);
  }
}

// pool in rain, soft, in a studio, camera; pool, touched, camera
void waterUndrawn(inout Water w, vec2 dir, float steep, float drawn) {
  w.v += (1.0 - drawn * drawn) * 0.5 * steep * steep * dir * dir;
}

// pool; pool, all options; pool under a sky; pool in rain, soft, in a studio, camera; pool, touched, camera; the field water
void waterWave(inout Water w, vec2 q, float t, vec2 dir, float k, float omega, float amp, float phase) {
  vec2 kv = dir * k;
  float th = dot(kv, q) - omega * t + phase;
  float s = sin(th);
  float c = cos(th);
  w.h += amp * s;
  w.g += amp * c * kv;
  w.hess -= amp * s * vec3(kv.x * kv.x, kv.y * kv.y, kv.x * kv.y);
}
