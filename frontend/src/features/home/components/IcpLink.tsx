const icpRegistration = '蜀ICP备20006375号-1'

export function IcpLink({ className = '' }: { className?: string }) {
  return (
    <a
      className={`underline-offset-4 hover:text-ink hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-focus ${className}`}
      href="https://beian.miit.gov.cn/"
      lang="zh-CN"
      rel="noopener noreferrer"
      target="_blank"
    >
      {icpRegistration}
    </a>
  )
}
