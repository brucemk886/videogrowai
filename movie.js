// TiktokSymphony 03b9337 · src/public/index.html
mountStudio("movie", `
<div class="page active" id="page-generate">
      <div class="page-header">
        <div>
          <div class="page-title">生成视频</div>
          <div class="page-desc">选择生成平台，提交视频后可在生成结果中预览、下载和发布</div>
        </div>
        <a href="#profiles" class="btn btn-outline btn-sm">管理账号</a>
      </div>

      <div class="form-group">
        <label class="form-label" for="gen-platform">生成平台</label>
        <select id="gen-platform" class="form-select"><option value="symphony">TikTok Symphony</option><option value="muse">Muse</option></select>
      </div>
      <div class="card" id="gen-muse" hidden>
        <div class="card-title">Muse 视频生成</div>
        <div id="gen-hook" hidden>
          <div class="form-row">
            <label class="form-group">接入方式<select id="gen-channel" class="form-select"><option value="native">Muse 原生 · Hooks</option><option value="proxy">Muse2API 代理</option></select></label>
            <div id="gen-device" class="museActions">
              <span id="gen-device-info" class="form-hint"></span>
              <button class="btn btn-outline" id="gen-check">刷新</button>
              <button class="btn btn-primary" id="gen-bind">＋ 添加 Muse 账号</button>
            </div>
          </div>
          <div id="gen-pool">
            <div class="form-hint">自动轮询 · 优先分配给最久未接单的空闲账号，每个账号同时处理 1 条。暂停只影响新任务。</div>
            <table class="museTable">
              <thead><tr><th>账号</th><th>状态</th><th>最近轮询</th><th>当前任务</th><th>操作</th></tr></thead>
              <tbody id="gen-devices"></tbody>
            </table>
          </div>
          <div id="gen-setup" hidden>
            <strong id="gen-target"></strong>
            <label id="gen-secret-box" hidden>一次性显示的设备密钥 · 只填入 Muse 安全连接页，请勿发到聊天中
              <input class="form-input" type="password" autocomplete="off" readonly id="gen-secret">
              <button class="btn btn-outline" id="gen-copy-key">复制密钥</button>
              <button class="btn btn-outline" id="gen-clear-key">隐藏并清除</button>
            </label>
            <button class="btn btn-outline" id="gen-copy-guide">复制给 Muse 的接入指令</button>
            <small>指令不含密钥。请在对应的 Muse 账号中完成验证并启用钩子。</small>
          </div>
        </div>
        <div class="form-row">
          <label class="form-group">生成数量<select class="form-select" id="gen-muse-count"><option value="1">1 条</option><option value="2">2 条</option><option value="3">3 条</option><option value="4">4 条</option></select></label>
          <label class="form-group">画面比例<select class="form-select" id="gen-muse-size"><option>9:16</option><option>16:9</option><option>1:1</option></select></label>
          <label class="form-group">期望时长<select class="form-select" id="gen-muse-duration">
            ${Array.from({length:27},(_,i)=>i+4).map(seconds=>`<option value="${seconds}"${seconds===5?' selected':''}>${seconds} 秒</option>`).join('')}
          </select></label>
        </div>
        <label class="form-group">提示词<textarea class="form-textarea" id="gen-muse-prompt" maxlength="3000" placeholder="描述主体、动作、镜头和场景"></textarea></label>
        <div class="form-group">
          <label class="form-label" for="gen-muse-files">参考图片（选填）</label>
          <input type="file" id="gen-muse-files" accept="image/jpeg,image/png,image/webp" multiple>
          <div class="refStrip" id="gen-muse-preview"></div>
          <div class="form-hint">不选图片时使用文生视频。最多 4 张，合计 10 MB，第一张作为起始画面参考。</div>
        </div>
        <p id="gen-muse-draft" hidden></p>
        <p id="gen-muse-status" role="status">正在读取 Muse 配置…</p>
        <button type="button" class="btn btn-primary" id="gen-muse-submit" disabled>使用 Muse 生成视频</button>
      </div>
      <div class="card" id="gen-symphony">
        <div class="card-title">🎬 生成设置</div>

        <div class="form-group">
          <label class="form-label">选择账号</label>
          <select class="form-select" id="gen-account">
            <option value="">-- 请选择账号 --</option>
          </select>
          <div class="form-hint" id="gen-account-credits"></div>
        </div>

        <div id="gen-mode-banner" style="padding:10px 12px;border:1px solid var(--border);border-radius:8px;background:var(--bg);margin-bottom:16px;color:var(--text2)">
          选择账号后自动显示该账号支持的生成方式
        </div>

        <div class="form-row" id="gen-seedance-options" style="display:none">
          <div class="form-group">
            <label class="form-label">生成类型</label>
            <select class="form-select" id="gen-type">
              <option value="T2V">文本生视频（Text to video）</option>
              <option value="I2V">关联图片（Image to video）</option>
              <option value="R2V">关联视频/素材（Reference to video）</option>
            </select>
          </div>
          <div class="form-group">
            <label class="form-label">AI 模型</label>
            <select class="form-select" id="gen-model">
              <option value="standard" data-rate="5">Dreamina Seedance 2.0 · 5 积分/秒</option>
              <option value="fast" data-rate="3">Dreamina Seedance 2.0 Fast · 3 积分/秒</option>
              <option value="mini" data-rate="2" selected>Dreamina Seedance 2.0 Mini · 2 积分/秒</option>
            </select>
          </div>
        </div>

        <div class="form-row">
          <div class="form-group" id="gen-duration-group">
            <label class="form-label">视频时长</label>
            <select class="form-select" id="gen-duration">
              <option value="4">4 秒</option>
              <option value="5" selected>5 秒</option>
              <option value="6">6 秒</option>
              <option value="7">7 秒</option>
              <option value="8">8 秒</option>
              <option value="9">9 秒</option>
              <option value="10">10 秒</option>
              <option value="11">11 秒</option>
              <option value="12">12 秒</option>
              <option value="13">13 秒</option>
              <option value="14">14 秒</option>
              <option value="15">15 秒</option>
            </select>
            <div class="form-hint">Seedance 2.0 当前支持 4–15 秒，步进 1 秒</div>
          </div>
          <div class="form-group">
            <label class="form-label">生成数量</label>
            <select class="form-select" id="gen-count"><option value="1">1 条</option><option value="2">2 条</option><option value="3">3 条</option><option value="4">4 条</option></select>
            <div class="form-hint" id="gen-count-hint">每条视频独立提交和计费</div>
          </div>
        </div>

        <div id="gen-reference-panel" style="display:none;padding:14px;border:1px solid var(--border);border-radius:10px;margin-bottom:16px">
          <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:10px">
            <strong>参考图片</strong>
            <select class="form-select" id="gen-reference-source" style="width:auto">
              <option value="generations">Generations</option>
              <option value="uploads">Uploads</option>
              <option value="ads_manager">Ads Manager</option>
              <option value="all" selected>全部来源</option>
            </select>
            <button type="button" class="btn btn-outline btn-sm">读取 Library</button>
            <button type="button" class="btn btn-outline btn-sm">随机选一张</button>
            <span class="form-hint" id="gen-reference-count">已选 0 张</span>
          </div>
          ${referenceUploader("gen")}
          <div class="form-group" id="gen-reference-videos-group" style="display:none;margin-top:12px;margin-bottom:0">
            <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:8px">
              <label class="form-label" style="margin:0">关联视频</label>
              <button type="button" class="btn btn-outline btn-sm">读取视频 Library</button>
              <span class="form-hint" id="gen-reference-video-count">已选 0 个视频</span>
            </div>
            <div class="reference-picker-grid" id="gen-reference-video-grid" style="margin-bottom:10px">
              <div class="empty" style="padding:12px">可读取已生成且带 VID 的视频</div>
            </div>
            <textarea class="form-textarea" id="gen-reference-video-lines" style="min-height:72px" placeholder="每行一个：视频 VID|预览URL&#10;例：v123456789|https://.../video.mp4"></textarea>
            <div class="form-hint">关联视频最多 3 个；手动填写时 VID 必填，预览 URL 可选。</div>
          </div>
        </div>

        <div class="form-group">
          <label class="form-label">提示词 / Prompt</label>
          <textarea class="form-textarea" id="gen-prompt" placeholder="描述你想要生成的视频内容...&#10;例: Create a 5 second TikTok ad showing a portable blender making a smoothie in a modern kitchen."></textarea>
        </div>

        <div class="form-group" id="gen-wait-group">
          <label style="display:flex;align-items:center;gap:8px;cursor:pointer">
            <input type="checkbox" id="gen-wait" checked> 等待生成完成（可能需要 1-5 分钟）
          </label>
        </div>

        <div class="creditSummary" aria-live="polite"><div><small>账号可用积分</small><strong class="wallet">—</strong></div><div><small>本次预计消耗</small><strong class="cost"></strong></div><div><small>预计剩余</small><strong class="left">—</strong></div><button class="btn btn-outline refreshBalance" type="button">刷新积分</button></div>
        <div class="form-hint billingNote"></div>
        <div role="status" class="notice"></div>
        <button class="btn btn-primary" id="gen-submit">
          🎬 开始生成
        </button>
      </div>

      <div class="card" id="gen-result-card" style="display:none">
        <div class="card-title">📦 生成结果 <button class="btn btn-outline btn-sm sync">刷新</button></div>
        <div id="gen-result"></div>
      </div>
    </div>
`)
