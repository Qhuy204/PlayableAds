/* rig3d.js: skinned characters for three.js playables, from the data that pack_rigged_glb.py writes.
   No loaders, no network, no storage. Needs window.THREE (three.rig.min.js) and window.RIG3D_DATA[name].

   const runner = RIG3D.load("runner", { rim: 0.35 });   // shared geometry, material, clips (once per character)
   const a = runner.clone();                             // own bones, skeleton and mixer
   scene.add(a.root); a.root.position.set(x, 0, z);
   a.play("run", { t: Math.random() });                  // loop by default for run/idle/cheer
   a.play("death", { fade: 0.1, once: true, onEnd: () => {} });
   a.update(dt);                                         // every frame, seconds
*/
(function () {
  "use strict";
  var T = window.THREE;
  var DATA = window.RIG3D_DATA || (window.RIG3D_DATA = {});

  function bytes(s) {
    var b = atob(s), u = new Uint8Array(b.length);
    for (var i = 0; i < b.length; i++) u[i] = b.charCodeAt(i);
    return u;
  }
  function arr(s, C) {
    var u = bytes(s);
    return new C(u.buffer, 0, u.byteLength / C.BYTES_PER_ELEMENT);
  }

  // ---------------------------------------------------------------- material: baked texture, optional rim and toon band
  function patchMaterial(mat, o) {
    if (!o.rim && !o.toon) return mat;
    var rimColor = new T.Color(o.rimColor === undefined ? 0xffffff : o.rimColor);
    mat.onBeforeCompile = function (sh) {
      sh.uniforms.rimColor = { value: rimColor };
      sh.uniforms.rimK = { value: new T.Vector3(o.rim || 0, o.rimPower || 2.5, o.toon || 0) };
      sh.vertexShader = sh.vertexShader
        .replace("void main() {", "varying vec3 vRN; varying vec3 vRV;\nvoid main() {")
        .replace(
          "#include <fog_vertex>",
          "#include <fog_vertex>\n#ifdef USE_SKINNING\n vRN = normalize(transformedNormal);\n#else\n vRN = normalize(normalMatrix * normal);\n#endif\n vRV = normalize(-mvPosition.xyz);"
        );
      sh.fragmentShader = sh.fragmentShader
        .replace("void main() {", "uniform vec3 rimColor; uniform vec3 rimK; varying vec3 vRN; varying vec3 vRV;\nvoid main() {")
        .replace(
          "#include <opaque_fragment>",
          "vec3 rn = normalize(vRN);\n" +
            "float ndl = dot(rn, normalize(vec3(-0.35, 0.8, 0.5)));\n" +
            "outgoingLight *= mix(1.0, mix(0.72, 1.06, smoothstep(-0.05, 0.12, ndl)), rimK.z);\n" +
            "outgoingLight += rimColor * rimK.x * pow(1.0 - clamp(dot(rn, normalize(vRV)), 0.0, 1.0), rimK.y);\n" +
            "#include <opaque_fragment>"
        );
    };
    mat.customProgramCacheKey = function () {
      return "rig3d-rim";
    };
    return mat;
  }

  function textureFrom(uri, onload) {
    var img = new Image();
    var tex = new T.Texture(img);
    tex.flipY = false; // glTF UVs
    tex.colorSpace = T.SRGBColorSpace;
    tex.generateMipmaps = true;
    tex.minFilter = T.LinearMipmapLinearFilter;
    tex.magFilter = T.LinearFilter;
    img.onload = function () {
      tex.needsUpdate = true;
      if (onload) onload();
    };
    img.src = uri;
    return tex;
  }

  // ---------------------------------------------------------------- one character: shared parts
  function Rig(name, d, o) {
    o = o || {};
    this.name = name;
    this.data = d;
    this.opts = o;
    var n = d.verts;
    // geometry
    var q = arr(d.pos, Int16Array), p = new Float32Array(n * 3);
    for (var i = 0; i < n; i++)
      for (var k = 0; k < 3; k++) p[i * 3 + k] = d.pc[k] + (q[i * 3 + k] / 32767) * d.ph[k];
    var uq = arr(d.uv, Uint16Array), uv = new Float32Array(n * 2);
    for (i = 0; i < n * 2; i++) uv[i] = d.uvo[i & 1] + (uq[i] / 65535) * d.uvs[i & 1];
    var g = new T.BufferGeometry();
    g.setAttribute("position", new T.BufferAttribute(p, 3));
    g.setAttribute("uv", new T.BufferAttribute(uv, 2));
    // skin: d.inf influences per vertex, the last weight implied (255 minus the others); expanded to 4 for three.js
    var ni = d.inf || 4, si = bytes(d.si), sw = d.sw ? bytes(d.sw) : new Uint8Array(0);
    var SI = new Uint8Array(n * 4), SW = new Uint8Array(n * 4);
    for (i = 0; i < n; i++) {
      var left = 255;
      for (k = 0; k < ni; k++) {
        SI[i * 4 + k] = si[i * ni + k];
        var wk = k < ni - 1 ? sw[i * (ni - 1) + k] : left;
        SW[i * 4 + k] = wk;
        left -= wk;
      }
    }
    g.setAttribute("skinIndex", new T.BufferAttribute(SI, 4));
    g.setAttribute("skinWeight", new T.BufferAttribute(SW, 4, true));
    if (d.col) g.setAttribute("color", new T.BufferAttribute(arr(d.col, Uint8Array), 3, true));
    g.setIndex(new T.BufferAttribute(arr(d.idx, d.idx32 ? Uint32Array : Uint16Array), 1));
    if (d.nrm) g.setAttribute("normal", new T.BufferAttribute(arr(d.nrm, Int8Array), 3, true));
    else if (o.rim || o.toon) g.computeVertexNormals();
    g.computeBoundingSphere();
    g.computeBoundingBox();
    this.geometry = g;
    // a generous sphere around the rest pose (animation stays near it), so skinned meshes cull without per-vertex work
    this.sphere = g.boundingSphere.clone();
    this.sphere.radius *= o.cullScale || 1.6;
    // material
    var self = this;
    this.ready = !d.tex;
    this._onReady = [];
    this.material =
      o.material ||
      patchMaterial(
        new T.MeshBasicMaterial({
          map: d.tex
            ? textureFrom(d.tex, function () {
                self.ready = true;
                self._onReady.forEach(function (f) { f(); });
              })
            : null,
          vertexColors: !!d.col,
          color: o.color === undefined ? 0xffffff : o.color,
        }),
        o
      );
    // skeleton template
    this.nb = d.bones.length;
    var ibm = arr(d.ibm, Float32Array);
    this.boneInverses = [];
    for (i = 0; i < this.nb; i++) this.boneInverses.push(new T.Matrix4().fromArray(ibm, i * 16));
    // clips
    this.clips = {};
    this.loops = {};
    for (var cn in d.clips) {
      this.clips[cn] = this._clip(cn, d.clips[cn]);
      this.loops[cn] = d.clips[cn].loop;
    }
  }

  Rig.prototype._clip = function (cn, c) {
    var d = this.data, tracks = [], times = new Float32Array(c.n);
    for (var f = 0; f < c.n; f++) times[f] = (c.d * f) / (c.n - 1);
    c.q.forEach(function (tq) {
      var v = arr(tq[1], Int16Array), m = v.length / 3, out = new Float32Array(m * 4);
      for (var i = 0; i < m; i++) {
        var x = v[i * 3] / 32767, y = v[i * 3 + 1] / 32767, z = v[i * 3 + 2] / 32767;
        var w = Math.sqrt(Math.max(0, 1 - x * x - y * y - z * z)); // stored with w >= 0
        var l = Math.sqrt(x * x + y * y + z * z + w * w) || 1;
        out[i * 4] = x / l; out[i * 4 + 1] = y / l; out[i * 4 + 2] = z / l; out[i * 4 + 3] = w / l;
      }
      tracks.push(new T.QuaternionKeyframeTrack(d.bones[tq[0]] + ".quaternion", times, out));
    });
    c.p.forEach(function (tp) {
      var v = arr(tp[1], Uint16Array), out = new Float32Array(v.length);
      for (var i = 0; i < v.length; i++) out[i] = tp[2][i % 3] + v[i] * tp[3][i % 3];
      tracks.push(new T.VectorKeyframeTrack(d.bones[tp[0]] + ".position", times, out));
    });
    return new T.AnimationClip(cn, c.d, tracks);
  };

  Rig.prototype.onReady = function (f) {
    if (this.ready) f();
    else this._onReady.push(f);
  };

  Rig.prototype.clipNames = function () {
    return Object.keys(this.clips);
  };

  Rig.prototype.duration = function (cn) {
    return this.clips[cn] ? this.clips[cn].duration : 0;
  };

  // a new animated instance sharing geometry, material and clips
  Rig.prototype.clone = function () {
    return new Actor(this);
  };

  // a static, non-skinned mesh of one pose (for cheap stand-ins, InstancedMesh crowds, end cards)
  Rig.prototype.bakePose = function (cn, t) {
    var a = new Actor(this);
    if (cn) {
      var act = a.mixer.clipAction(this.clips[cn]);
      act.play();
      a.mixer.setTime(t || 0);
    }
    a.root.updateMatrixWorld(true);
    a.skeleton.update();
    var src = this.geometry.attributes.position, n = src.count, out = new Float32Array(n * 3), v = new T.Vector3();
    for (var i = 0; i < n; i++) {
      v.fromBufferAttribute(src, i);
      a.mesh.applyBoneTransform(i, v);
      out[i * 3] = v.x; out[i * 3 + 1] = v.y; out[i * 3 + 2] = v.z;
    }
    var g = new T.BufferGeometry();
    g.setAttribute("position", new T.BufferAttribute(out, 3));
    g.setAttribute("uv", this.geometry.attributes.uv);
    if (this.geometry.attributes.color) g.setAttribute("color", this.geometry.attributes.color);
    g.setIndex(this.geometry.index);
    if (this.opts.rim || this.opts.toon) g.computeVertexNormals();
    g.computeBoundingSphere();
    return g;
  };

  // ---------------------------------------------------------------- one instance
  function Actor(rig) {
    var d = rig.data, i;
    this.rig = rig;
    this.root = new T.Group();
    this.root.name = rig.name;
    var bones = [];
    for (i = 0; i < rig.nb; i++) {
      var b = new T.Bone();
      b.name = d.bones[i];
      b.position.set(d.rt[i * 3], d.rt[i * 3 + 1], d.rt[i * 3 + 2]);
      b.quaternion.set(d.rq[i * 4], d.rq[i * 4 + 1], d.rq[i * 4 + 2], d.rq[i * 4 + 3]);
      bones.push(b);
    }
    for (i = 0; i < rig.nb; i++) (d.parents[i] >= 0 ? bones[d.parents[i]] : this.root).add(bones[i]);
    this.bones = bones;
    this.skeleton = new T.Skeleton(bones, rig.boneInverses);
    var m = new T.SkinnedMesh(rig.geometry, rig.material);
    m.boundingSphere = rig.sphere; // shared, rest-pose based: skips per-vertex sphere fitting per instance
    this.root.add(m);
    m.bind(this.skeleton, new T.Matrix4());
    this.mesh = m;
    this.mixer = new T.AnimationMixer(this.root);
    this.actions = {};
    this.current = null;
    this.clip = null;
    var self = this;
    this.mixer.addEventListener("finished", function (e) {
      var cb = self._onEnd;
      if (cb && e.action === self.current) {
        self._onEnd = null;
        cb(self.clip);
      }
    });
  }

  Actor.prototype.action = function (cn) {
    var a = this.actions[cn];
    if (!a) {
      var clip = this.rig.clips[cn];
      if (!clip) throw new Error("rig3d: no clip '" + cn + "' on " + this.rig.name + " (" + this.rig.clipNames().join(", ") + ")");
      a = this.actions[cn] = this.mixer.clipAction(clip);
    }
    return a;
  };

  // play a clip: o.fade (s, cross-fade from the current clip, default 0.15), o.once / o.loop, o.speed,
  // o.t (start offset 0..1 of the clip, to desync a crowd), o.onEnd (once clips), o.restart (replay if current)
  Actor.prototype.play = function (cn, o) {
    o = o || {};
    var next = this.action(cn);
    if (next === this.current && !o.restart) {
      if (o.speed !== undefined) next.timeScale = o.speed;
      return this;
    }
    var once = o.once !== undefined ? o.once : o.loop !== undefined ? !o.loop : !this.rig.loops[cn];
    next.reset();
    next.setLoop(once ? T.LoopOnce : T.LoopRepeat, Infinity);
    next.clampWhenFinished = once;
    next.timeScale = o.speed === undefined ? 1 : o.speed;
    if (o.t) next.time = o.t * next.getClip().duration;
    next.setEffectiveWeight(1);
    next.play();
    var fade = o.fade === undefined ? 0.15 : o.fade;
    if (this.current && this.current !== next && fade > 0) this.current.crossFadeTo(next, fade, false);
    else if (this.current && this.current !== next) this.current.stop();
    this.current = next;
    this.clip = cn;
    this._onEnd = o.onEnd || null;
    return this;
  };

  Actor.prototype.stop = function () {
    this.mixer.stopAllAction();
    this.current = null;
    this.clip = null;
    return this;
  };

  Actor.prototype.update = function (dt) {
    this.mixer.update(dt);
    return this;
  };

  // another instance of the same character
  Actor.prototype.clone = function () {
    return new Actor(this.rig);
  };

  Actor.prototype.dispose = function () {
    this.mixer.stopAllAction();
    this.mixer.uncacheRoot(this.root);
    if (this.root.parent) this.root.parent.remove(this.root);
    if (this.skeleton.boneTexture) this.skeleton.dispose();
  };

  // ---------------------------------------------------------------- helpers

  // a soft round shadow to put under every character (a plane on the ground, shared texture)
  var shadowTex = null;
  function blobShadow(radius, opacity) {
    if (!shadowTex) {
      var c = document.createElement("canvas");
      c.width = c.height = 64;
      var x = c.getContext("2d"), gr = x.createRadialGradient(32, 32, 2, 32, 32, 31);
      gr.addColorStop(0, "rgba(0,0,0,1)");
      gr.addColorStop(0.55, "rgba(0,0,0,0.55)");
      gr.addColorStop(1, "rgba(0,0,0,0)");
      x.fillStyle = gr;
      x.fillRect(0, 0, 64, 64);
      shadowTex = new T.CanvasTexture(c);
    }
    var m = new T.Mesh(
      new T.PlaneGeometry(radius * 2, radius * 2),
      new T.MeshBasicMaterial({ map: shadowTex, transparent: true, opacity: opacity === undefined ? 0.45 : opacity, depthWrite: false })
    );
    m.rotation.x = -Math.PI / 2;
    m.position.y = 0.005;
    m.renderOrder = -1;
    return m;
  }

  var cache = {};
  window.RIG3D = {
    version: 1,
    // RIG3D.load(name, {rim: 0..1, rimPower: 2.5, rimColor: 0xffffff, toon: 0..1, color, cullScale, material})
    load: function (name, o) {
      if (cache[name]) return cache[name];
      var d = DATA[name];
      if (!d) throw new Error("rig3d: RIG3D_DATA['" + name + "'] missing: include " + name + "_rig.js after rig3d.js");
      return (cache[name] = new Rig(name, d, o));
    },
    names: function () {
      return Object.keys(DATA);
    },
    blobShadow: blobShadow,
    Rig: Rig,
    Actor: Actor,
  };
})();
