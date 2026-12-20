{ stdenv, lib, makeWrapper, nodejs }:

stdenv.mkDerivation {
  pname = "term-pal";
  version = (lib.importJSON ../package.json).version;
  src = ../.;

  nativeBuildInputs = [ makeWrapper ];

  dontConfigure = true;
  dontBuild = true;

  installPhase = ''
    runHook preInstall

    datadir="$out/share/term-pal"
    mkdir -p "$datadir" "$out/bin"
    cp -r bin lib package.json "$datadir/"

    makeWrapper ${lib.getExe nodejs} "$out/bin/term-pal" --add-flags "$datadir/bin/term-pal.mjs"
    install -Dm644 completions/term-pal.bash "$out/share/bash-completion/completions/term-pal"
    install -Dm644 completions/_term-pal "$out/share/zsh/site-functions/_term-pal"

    runHook postInstall
  '';

  meta = with lib; {
    description = "Edit a project's JSON color palette in the terminal, with live previews";
    homepage = "https://github.com/daniel-dalegowski/term-pal";
    license = licenses.mit;
    mainProgram = "term-pal";
    platforms = platforms.unix;
  };
}
