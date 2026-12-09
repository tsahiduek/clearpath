variable "project" {
  type        = string
  description = "Instance folder name, such as medusa. Not a GitHub URL."
}

variable "instance_repo" {
  type        = string
  description = "Instance repository Cursor clones. Example: github.com/tsahiduek/clearpath"
}

variable "git_branch" {
  type    = string
  default = "main"
}

variable "cron" {
  type    = string
  default = "*/15 * * * *"
}

variable "enabled" {
  type    = bool
  default = true
}
