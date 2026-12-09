provider "cursor" {}

resource "cursor_platform_workflow" "design" {
  name        = "ClearPath design ${var.project}"
  description = "Ask for triage approval, read the design review, then follow the design prompt when a task needs a model."
  enabled     = var.enabled
  git_repo    = var.instance_repo
  git_branch  = var.git_branch

  # The stored prompt is the runner with the instance name filled in.
  # agents/design/prompt.md is not copied here. The run reads it from the clone.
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
