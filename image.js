// TiktokSymphony 03b9337 · src/public/index.html
mountStudio("image", `
<div class="page active" id="page-images">
      <div class="page-header">
        <div>
          <div class="page-title">图片生成</div>
          <div class="page-desc">9:16 竖图 · 参考图最多 4 张，每次可生成 1–4 张</div>
        </div>
        <a href="#profiles" class="btn btn-outline btn-sm">管理账号</a>
      </div>

      <div class="card" id="canvas-one" hidden>
        <div class="card-title">共享画布 · 自动接单</div>
        <p class="form-hint">下方选择当前 Chrome 已登录的素材账号，绑定专用画布节点后开启。一个账号使用一个 Chrome 配置，保持网站和画布打开。</p>
        <button type="button" class="btn btn-outline">开启接单</button>
        <a class="btn btn-outline" target="_blank" rel="noopener noreferrer" href="https://ads.tiktok.com/creative/creativestudio/create">打开 Symphony</a>
        <div role="status" class="form-hint" style="margin-top:10px"></div>
      </div>
      <div class="card">
        <div class="card-title">🖼️ 图片生成设置</div>
        <div class="form-row" style="grid-template-columns:repeat(3,minmax(0,1fr))">
          <div class="form-group">
            <label class="form-label">本机接单与素材账号</label>
            <select class="form-select" id="image-account">
              <option value="">-- 请选择账号 --</option>
            </select>
            <div class="form-hint" id="image-account-credits"></div>
          </div>
          <div class="form-group">
            <label class="form-label">图片模型</label>
            <input class="form-input" value="Nano Banana" readonly>
            <div class="form-hint">TikTok Symphony · 文生图 / 图生图</div>
          </div>
          <div class="form-group">
            <label class="form-label" for="image-count">生成数量</label>
            <select class="form-select" id="image-count">
              <option value="1">1 张</option>
              <option value="2">2 张</option>
              <option value="3">3 张</option>
              <option value="4">4 张</option>
            </select>
            <div class="form-hint">同一提示词和参考图，每张独立生成</div>
          </div>
        </div>

        <div class="form-group">
          <label class="form-label">图片提示词</label>
          <textarea class="form-textarea" id="image-prompt" placeholder="描述要生成的图片，例如：A premium portable blender product photo on a clean kitchen counter, vertical ad composition"></textarea>
        </div>

        <div style="padding:14px;border:1px solid var(--border);border-radius:10px;margin-bottom:16px">
          <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:10px">
            <strong>参考图片（可选）</strong>
            <select class="form-select" id="image-reference-source" style="width:auto">
              <option value="generations">Generations</option>
              <option value="uploads">Uploads</option>
              <option value="ads_manager">Ads Manager</option>
              <option value="all" selected>全部来源</option>
            </select>
            <button type="button" class="btn btn-outline btn-sm">读取 Library</button>
            <button type="button" class="btn btn-outline btn-sm">随机选一张</button>
            <span class="form-hint" id="image-reference-count">已选 0/4 张</span>
          </div>
          ${referenceUploader("image")}
        </div>

        <div class="creditSummary" aria-live="polite"><div><small>账号可用积分</small><strong class="wallet">—</strong></div><div><small>预计消耗</small><strong class="cost"></strong></div><div><small>当前账号预计剩余</small><strong class="left">—</strong></div><button class="btn btn-outline refreshBalance" type="button">刷新积分</button></div>
        <div class="form-hint billingNote"></div>
        <div role="status" class="notice"></div>
        <button class="btn btn-primary" id="image-submit">生成图片</button>
        <a class="btn btn-outline" href="#results">查看生成结果</a>
      </div>
    </div>
`)
