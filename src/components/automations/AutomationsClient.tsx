"use client";

import React, { useState } from "react";
import { Activity, Play, RefreshCw } from "lucide-react";
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardHeader,
  PageHeader,
} from "@/components/ui/primitives";
import type {
  AutomationWorkflowRecord,
  BackgroundJobRecord,
} from "@/types/agencyos";

export function AutomationsClient({
  initialWorkflows,
  initialJobs,
}: {
  initialWorkflows: AutomationWorkflowRecord[];
  initialJobs: BackgroundJobRecord[];
}) {
  const [workflows, setWorkflows] = useState(initialWorkflows);
  const [jobs, setJobs] = useState(initialJobs);
  const [running, setRunning] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  async function refresh() {
    const res = await fetch("/api/automations");
    if (res.ok) {
      const data = await res.json();
      setWorkflows(data.workflows || []);
      setJobs(data.jobs || []);
    }
  }

  async function handleToggle(workflowId: string, isEnabled: boolean) {
    await fetch("/api/automations", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "toggle_workflow", workflowId, isEnabled }),
    });
    await refresh();
  }

  async function handleEnqueueRescore() {
    await fetch("/api/automations", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "enqueue_job", jobType: "rescore_all" }),
    });
    setNotice("Enqueued rescore_all background job.");
    await refresh();
  }

  async function handleRunWorker() {
    setRunning(true);
    setNotice(null);
    try {
      const res = await fetch("/api/automations", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "run_worker", limit: 5 }),
      });
      const data = await res.json();
      setNotice(`Worker processed ${data.processed} job(s), ${data.failed} failed.`);
      await refresh();
    } finally {
      setRunning(false);
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Automations & Background Worker Queue"
        description="Event-driven workflow rules and durable background job queue with retry tracking."
        actions={
          <>
            <Button variant="secondary" onClick={handleEnqueueRescore}>
              <RefreshCw className="h-4 w-4" />
              Queue Rescore Job
            </Button>
            <Button onClick={handleRunWorker} disabled={running}>
              <Play className="h-4 w-4" />
              {running ? "Processing..." : "Run Worker Tick"}
            </Button>
          </>
        }
      />

      {notice ? (
        <div className="rounded-lg border border-blue-500/30 bg-blue-500/10 px-4 py-2.5 text-xs text-blue-200">
          {notice}
        </div>
      ) : null}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <div className="flex items-center gap-2">
              <Activity className="h-4 w-4 text-blue-400" />
              <h2 className="text-sm font-semibold">Workflow Rules</h2>
            </div>
          </CardHeader>
          <CardContent className="divide-y divide-[#232836] p-0">
            {workflows.map((wf) => (
              <div
                key={wf.id}
                className="flex items-center justify-between gap-4 px-5 py-4 text-xs"
              >
                <div>
                  <div className="font-medium text-[#F3F5F8]">{wf.name}</div>
                  <div className="mt-0.5 font-mono text-[11px] text-[#64748B]">
                    Trigger: {wf.triggerEvent} → {wf.actionType}
                  </div>
                </div>
                <Button
                  size="sm"
                  variant={wf.isEnabled ? "emerald" : "secondary"}
                  onClick={() => handleToggle(wf.id, !wf.isEnabled)}
                >
                  {wf.isEnabled ? "Enabled" : "Paused"}
                </Button>
              </div>
            ))}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <h2 className="text-sm font-semibold">Background Job Queue</h2>
            <Badge variant="neutral">{jobs.length} recent jobs</Badge>
          </CardHeader>
          <CardContent className="divide-y divide-[#232836] p-0">
            {jobs.length === 0 ? (
              <div className="p-6 text-center text-xs text-[#64748B]">
                Queue is empty. Discovery runs automatically queue website audits here.
              </div>
            ) : (
              jobs.map((job) => (
                <div key={job.id} className="space-y-1 px-5 py-3 text-xs">
                  <div className="flex items-center justify-between">
                    <span className="font-mono font-medium text-[#F3F5F8]">{job.jobType}</span>
                    <Badge
                      variant={
                        job.status === "completed"
                          ? "emerald"
                          : job.status === "failed"
                            ? "rose"
                            : "amber"
                      }
                    >
                      {job.status} (try {job.attempts}/{job.maxAttempts})
                    </Badge>
                  </div>
                  {job.lastError ? (
                    <div className="text-rose-300">{job.lastError}</div>
                  ) : null}
                </div>
              ))
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
