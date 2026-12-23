# 部署 workflow 的 repo 專屬必要項,共用的 YAML 語法樹查詢工具(#1825)。
# 與 scripts/workflow-guards.rb(共同不變式,來源 purrdr.ios)互補:那支管「鎖 commit、不容錯、機密、concurrency」,
# 這裡管「這支 workflow 一定要有／不可以有什麼」。全部在 Psych 解析出的語法樹上判斷:
# 「某個 job 的某個 step 的 run 內有這個指令」,註解、key 名稱、其他 step 的文字都不算。
require "yaml"

class WF
  attr_reader :path, :doc, :errors

  def initialize(path)
    @path = path
    @errors = []
    begin
      stream = Psych.parse_stream(File.read(path))
      abort "#{path} 含 #{stream.children.size} 份 YAML 文件(只允許一份)" unless stream.children.size == 1
      @doc = YAML.safe_load(File.read(path), aliases: false)
    rescue Psych::Exception => e
      abort "#{path} 不是合法的 YAML:#{e.message}"
    end
    @jobs = @doc["jobs"] or abort "#{path} 沒有 jobs"
  end

  def fail(msg) = @errors << "#{@path}: #{msg}"

  def done
    return exit(0) if @errors.empty?
    warn @errors.uniq
    exit 1
  end

  # YAML 1.1 會把 `on` 解析成 true。
  def triggers = @doc["on"] || @doc[true]

  def job(name)
    @jobs[name] || (fail("缺少 job #{name}"); nil)
  end

  def steps(job_name) = (job(job_name) || {})["steps"] || []
  def needs(job_name) = Array((job(job_name) || {})["needs"]).map(&:to_s).sort
  # run 實際會執行的指令:整份 workflow 只呼叫一次共用守門的 `--print-commands-json`
  # (scripts/workflow-guards.rb,去掉 shell 註解;單雙引號內的 `#`、`$#`、`${#x}`、`\#` 不算註解),
  # 依 job id 與步驟序號對應回每個 step;不在這裡自己寫一份解析。
  def run_of(step)
    @commands ||= load_commands
    @commands[step.object_id].to_s
  end

  def load_commands
    require "json"
    require "open3"
    out, err, st = Open3.capture3("ruby", File.expand_path("workflow-guards.rb", __dir__), @path, "--print-commands-json")
    abort "workflow-guards.rb --print-commands-json 失敗:#{err}" unless st.success?
    by_job = JSON.parse(out)["jobs"]
    map = {}
    @jobs.each do |jn, j|
      (j["steps"] || []).each_with_index do |s, i|
        entry = by_job.dig(jn, i)
        abort "#{@path}: jobs.#{jn}.steps[#{i}] 與 --print-commands-json 的序號不一致" unless entry && entry["index"] == i
        map[s.object_id] = entry["commands"]
      end
    end
    map
  end

  def step_where(job_name)
    steps(job_name).each_with_index { |s, i| return [s, i] if yield(s) }
    nil
  end

  def runs
    @jobs.flat_map { |jn, j| (j["steps"] || []).each_with_index.map { |s, i| ["jobs.#{jn}.steps[#{i}]", run_of(s)] } }
  end

  def scalars
    out = []
    walk = lambda do |node, where|
      case node
      when Hash then node.each { |k, v| walk.call(v, "#{where}/#{k}") }
      when Array then node.each_with_index { |v, i| walk.call(v, "#{where}[#{i}]") }
      else out << [where, node.to_s]
      end
    end
    walk.call(@doc, "")
    out
  end

  # 某個 job 的某個 step 的 run 內有符合的文字。
  def require_run(job_name, re, msg)
    return unless job(job_name)
    fail("#{msg}(jobs.#{job_name} 沒有 run 含 #{re.inspect})") unless steps(job_name).any? { |s| run_of(s) =~ re }
  end

  def forbid_run(re, msg)
    runs.each { |where, r| fail("#{msg}(#{where})") if r =~ re }
  end

  def forbid_scalar(re, msg)
    scalars.each { |where, v| fail("#{msg}(#{where}:#{v[0, 80]})") if v =~ re }
  end

  def require_job_if(job_name, re, msg)
    j = job(job_name) or return
    fail("#{msg}(jobs.#{job_name}.if 是 #{j["if"].inspect})") unless j["if"].to_s =~ re
  end

  def require_needs(job_name, list)
    return unless job(job_name)
    fail("jobs.#{job_name}.needs 必須是 #{list.sort}(目前 #{needs(job_name)})") unless needs(job_name) == list.sort
  end

  def require_environment(job_name, env)
    j = job(job_name) or return
    fail("jobs.#{job_name}.environment 必須是 #{env}(目前 #{j["environment"].inspect})") unless j["environment"] == env
  end

  def checkout_step(job_name)
    step_where(job_name) { |s| s["uses"].to_s.start_with?("actions/checkout@") }
  end

  def require_full_history(job_name)
    s, = checkout_step(job_name)
    w = s && s["with"].is_a?(Hash) ? s["with"] : {}
    fail("jobs.#{job_name} 的 checkout 必須 fetch-depth: 0 且 fetch-tags: true(算 tag 之後的次數)") unless w["fetch-depth"] == 0 && w["fetch-tags"] == true
  end

  # 部署那一步:wrangler pages deploy 只能出現在重試函式裡(`if npx wrangler ... --branch=<b>; then`),最後一行呼叫 deploy_with_retry。
  def require_retrying_deploy(job_name, branch)
    return unless job(job_name)
    deploy_steps = steps(job_name).select { |s| run_of(s) =~ /wrangler\s+pages\s+deploy/ }
    return fail("jobs.#{job_name} 沒有 wrangler pages deploy 的步驟") if deploy_steps.size != 1
    r = run_of(deploy_steps[0])
    lines = r.lines.map(&:strip).reject(&:empty?)
    wr = lines.select { |l| l =~ /wrangler\s+pages\s+deploy/ }
    fail("jobs.#{job_name} 的 wrangler pages deploy 必須只出現在重試函式內(if npx wrangler …; then)") unless wr.size == 1 && wr[0] =~ /\Aif npx wrangler pages deploy dist /
    fail("jobs.#{job_name} 必須部署到 --branch=#{branch}") unless wr[0] =~ /--branch=#{Regexp.escape(branch)}(\s|;|\z)/
    fail("jobs.#{job_name} 的部署必須經 deploy_with_retry(最後一行呼叫)") unless lines.last == "deploy_with_retry" && r =~ /deploy_with_retry\(\)\s*\{/
    steps(job_name).each { |s| fail("jobs.#{job_name} 的 wrangler 部署必須在自己的步驟內") if s != deploy_steps[0] && run_of(s) =~ /wrangler\s+pages\s+deploy/ }
  end

  # build job 的標準流程:取回先前 dist → 安裝 → build → 掃描 → 保存;掃描在 build 之後、保存之前,沿用時略過 build 與保存。
  def require_build_flow(job_name, mode:, build_cmd:, artifact:)
    return unless job(job_name)
    reuse = "steps.reuse.outputs.reused != 'true'"
    restore, ri = step_where(job_name) { |s| s["id"] == "reuse" }
    fail("jobs.#{job_name} 缺少重跑時取回 dist 的步驟(id: reuse)") unless restore
    if restore
      fail("jobs.#{job_name} 取回 dist 必須只在重跑時(run_attempt != 1)") unless restore["if"].to_s == "github.run_attempt != '1'"
      fail("jobs.#{job_name} 取回 dist 必須用 gh run download 取 #{artifact}") unless run_of(restore) =~ /gh run download/ && run_of(restore).include?(artifact.sub("${{ github.run_id }}", "$GITHUB_RUN_ID"))
    end
    install, = step_where(job_name) { |s| run_of(s).strip == "npm ci" }
    fail("jobs.#{job_name} 的 npm ci 沿用 dist 時要略過") unless install && install["if"].to_s == reuse
    build, bi = step_where(job_name) { |s| run_of(s).strip == build_cmd }
    fail("jobs.#{job_name} 缺少 run 剛好是 `#{build_cmd}` 的 build 步驟") unless build
    fail("jobs.#{job_name} 的 build 沿用 dist 時要略過") if build && build["if"].to_s != reuse
    scan, si = step_where(job_name) { |s| run_of(s).strip == "scripts/scan-dist.sh #{mode} dist" }
    fail("jobs.#{job_name} 缺少 `scripts/scan-dist.sh #{mode} dist`(沿用的 dist 也要掃,不可有 if)") unless scan && scan["if"].nil?
    up, ui = step_where(job_name) { |s| s["uses"].to_s.start_with?("actions/upload-artifact@") }
    fail("jobs.#{job_name} 缺少保存 dist 的 upload-artifact") unless up
    if up
      fail("jobs.#{job_name} 保存的 artifact 名稱必須是 #{artifact}") unless (up["with"] || {})["name"] == artifact
      fail("jobs.#{job_name} 沿用 dist 時不重複保存") unless up["if"].to_s == reuse
    end
    fail("jobs.#{job_name} 的順序必須是 取回 → build → 掃描 → 保存") unless ri && bi && si && ui && ri < bi && bi < si && si < ui
  end

  def require_download_then_deploy(job_name, artifact)
    return unless job(job_name)
    dl, di = step_where(job_name) { |s| s["uses"].to_s.start_with?("actions/download-artifact@") }
    fail("jobs.#{job_name} 缺少取回 build 好的 dist(download-artifact)") unless dl
    fail("jobs.#{job_name} 取回的 artifact 必須是 #{artifact}") if dl && (dl["with"] || {})["name"] != artifact
    _, wi = step_where(job_name) { |s| run_of(s) =~ /wrangler\s+pages\s+deploy/ }
    fail("jobs.#{job_name} 必須先取回 dist 才部署") unless di && wi && di < wi
  end
end
