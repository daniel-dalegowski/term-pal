# Bash completion for term-pal.
_term_pal() {
    local cur=${COMP_WORDS[COMP_CWORD]} prev=${COMP_WORDS[COMP_CWORD-1]}
    COMPREPLY=()
    case $prev in
        # A preview name, which depends on the palette.
        --print) mapfile -t COMPREPLY < <(compgen -W all -- "$cur"); return ;;
        --override|--base) ;;
        *)
            if [[ $cur == -* ]]; then
                mapfile -t COMPREPLY < <(compgen -W "--override --base --save --print --check --256 --version --help" -- "$cur")
                return
            fi ;;
    esac
    compopt -o filenames
    mapfile -t COMPREPLY < <(compgen -f -- "$cur")
}
complete -F _term_pal term-pal
