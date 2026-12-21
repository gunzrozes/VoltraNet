export interface PushScriptOptions {
  origin: string;
  workspaceId: string;
  token: string;
  wanInterface: string;
  intervalSeconds?: 15 | 30 | 60;
  includeCheckCertNo?: boolean;
  enableRemoteCommands?: boolean;
  maxItems?: number;
}

function sanitizeRosString(val: string): string {
  return String(val || '')
    .replace(/["\\\r\n$]/g, '')
    .trim();
}

export function buildPushAgentBody(opts: PushScriptOptions): string {
  const cleanOrigin = String(opts.origin || '').replace(/\/+$/, '');
  const apiUrl = sanitizeRosString(`${cleanOrigin}/api/mikrotik/push?format=ros`);
  const wsId = sanitizeRosString(opts.workspaceId || 'default');
  const token = sanitizeRosString(opts.token || 'GANTI_TOKEN_RAHASIA_ANDA');
  const wanIf = sanitizeRosString(opts.wanInterface || 'ether1') || 'ether1';
  const maxItems = Math.min(120, Math.max(10, opts.maxItems ?? 60));
  const checkCert = opts.includeCheckCertNo ? ' check-certificate=no' : '';
  const allowExec = opts.enableRemoteCommands !== false;

  const lines = [
    `# GUNZ Push NAT Agent (RouterOS v6 & v7)`,
    `:local apiUrl "${apiUrl}"`,
    `:local wsId "${wsId}"`,
    `:local pushToken "${token}"`,
    `:local wanIf "${wanIf}"`,
    `:local maxItems ${maxItems}`,
    ``,
    `:local cpu [/system resource get cpu-load]`,
    `:local totMem [/system resource get total-memory]`,
    `:local freeMem [/system resource get free-memory]`,
    `:local up [/system resource get uptime]`,
    `:local board [/system resource get board-name]`,
    `:local ver [/system resource get version]`,
    `:local rx 0`,
    `:local tx 0`,
    `:do {`,
    `  :local mon [/interface monitor-traffic $wanIf once as-value]`,
    `  :set rx ($mon->"rx-bits-per-second")`,
    `  :set tx ($mon->"tx-bits-per-second")`,
    `} on-error={}`,
    ``,
    `:local payload ("META|" . $cpu . "|" . $totMem . "|" . $freeMem . "|" . $up . "|" . $board . "|" . $ver . "|" . $rx . "|" . $tx)`,
    ``,
    `# Active PPPoE users`,
    `:local pCnt 0`,
    `:do {`,
    `  :foreach p in=[/ppp active find] do={`,
    `    :if ($pCnt < $maxItems) do={`,
    `      :local u [/ppp active get $p name]`,
    `      :local a [/ppp active get $p address]`,
    `      :local t [/ppp active get $p uptime]`,
    `      :set payload ($payload . "\\nPPP|" . $u . "|" . $a . "|" . $t)`,
    `      :set pCnt ($pCnt + 1)`,
    `    }`,
    `  }`,
    `} on-error={}`,
    ``,
    `# Active Hotspot users`,
    `:local hCnt 0`,
    `:do {`,
    `  :foreach h in=[/ip hotspot active find] do={`,
    `    :if ($hCnt < $maxItems) do={`,
    `      :local hu [/ip hotspot active get $h user]`,
    `      :local ha [/ip hotspot active get $h address]`,
    `      :local ht [/ip hotspot active get $h uptime]`,
    `      :local bi [/ip hotspot active get $h bytes-in]`,
    `      :local bo [/ip hotspot active get $h bytes-out]`,
    `      :set payload ($payload . "\\nHS|" . $hu . "|" . $ha . "|" . $ht . "|" . $bi . "|" . $bo)`,
    `      :set hCnt ($hCnt + 1)`,
    `    }`,
    `  }`,
    `} on-error={}`,
    ``,
    `# Simple Queues`,
    `:local qCnt 0`,
    `:do {`,
    `  :foreach q in=[/queue simple find] do={`,
    `    :if ($qCnt < $maxItems) do={`,
    `      :local qn [/queue simple get $q name]`,
    `      :local qt [/queue simple get $q target]`,
    `      :local qm [/queue simple get $q max-limit]`,
    `      :local qp [/queue simple get $q parent]`,
    `      :local qy [/queue simple get $q queue]`,
    `      :local qb [/queue simple get $q bytes]`,
    `      :local qd [/queue simple get $q disabled]`,
    `      :set payload ($payload . "\\nQ|" . $qn . "|" . $qt . "|" . $qm . "|" . $qp . "|" . $qy . "|" . $qb . "|" . $qd)`,
    `      :set qCnt ($qCnt + 1)`,
    `    }`,
    `  }`,
    `} on-error={}`,
    ``,
    `:local headers ("Content-Type:text/plain,x-workspace-id:" . $wsId . ",x-mikrotik-token:" . $pushToken)`,
    `:local resp [/tool fetch url=$apiUrl http-method=post http-header-field=$headers http-data=$payload${checkCert} as-value output=user]`,
  ];

  if (allowExec) {
    lines.push(
      `:local cmdText ($resp->"data")`,
      `:if ([:len $cmdText] > 0) do={`,
      `  :local rest ($cmdText . "\\n")`,
      `  :while ([:len $rest] > 0) do={`,
      `    :local nl [:find $rest "\\n"]`,
      `    :local line ""`,
      `    :if ([:typeof $nl] = "num") do={`,
      `      :set line [:pick $rest 0 $nl]`,
      `      :set rest [:pick $rest ($nl + 1) [:len $rest]]`,
      `    } else={`,
      `      :set line $rest`,
      `      :set rest ""`,
      `    }`,
      `    :if ([:len $line] > 5) do={`,
      `      :log info ("GUNZ Push exec: " . $line)`,
      `      :do { [:parse $line] } on-error={ :log warning ("GUNZ Push err: " . $line) }`,
      `    }`,
      `  }`,
      `}`
    );
  }

  return lines.join('\n');
}

export function buildPushSchedulerCommand(intervalSeconds: 15 | 30 | 60 = 30): string {
  return [
    `/system scheduler remove [find name="gunz-push-sched"]`,
    `/system scheduler add name="gunz-push-sched" interval=${intervalSeconds}s start-time=startup on-event="/system script run gunz-push-agent"`,
  ].join('\n');
}

export function buildPushTerminalInstaller(opts: PushScriptOptions): string {
  const body = buildPushAgentBody(opts)
    .split('\n')
    .filter((l) => !l.trim().startsWith('#') && l.trim().length > 0)
    .join('\n');
  const sched = buildPushSchedulerCommand(opts.intervalSeconds || 30);
  return [
    `/system script remove [find name="gunz-push-agent"]`,
    `/system script add name="gunz-push-agent" policy=read,write,test,policy,sensitive,reboot source={`,
    body,
    `}`,
    sched,
    `/system script run gunz-push-agent`,
  ].join('\n');
}
