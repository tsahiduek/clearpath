terraform {
  required_providers {
    cursor = {
      source = "cursor/cursor"
    }
  }
}

provider "cursor" {}

resource "cursor_platform_workflow" "triage" {
  name        = "ClearPath triage ${var.project}"
  description = "Run issue_picker. Follow the triage prompt only when an issue is picked."
  enabled     = var.enabled
  git_repo    = var.instance_repo
  git_branch  = var.git_branch

  # The stored prompt is the runner with the instance name filled in.
  # agents/triage/prompt.md is not copied here. The run reads it from the clone.
  prompt = templatefile("${path.module}/runner.md.tftpl", {
    project = var.project
  })

  trigger = [
    {
      cron = {
        schedule = var.cron
      }
    }
  ]
}
