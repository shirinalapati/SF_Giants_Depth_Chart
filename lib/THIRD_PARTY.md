# Third-party dependencies

These upstream JARs are bundled unchanged so the app can compile and run offline.

| Dependency | Version | License | Source |
| --- | --- | --- | --- |
| SQLite JDBC | 3.50.3.0 | Apache-2.0 (includes additional upstream notices) | https://github.com/xerial/sqlite-jdbc |
| Gson | 2.13.2 | Apache-2.0 | https://github.com/google/gson |
| SLF4J API and no-op binding | 1.7.36 | MIT | https://www.slf4j.org/license.html |

License texts are in licenses/. SQLite JDBC also embeds its notices in the JAR.
Downloaded from https://repo.maven.apache.org/maven2/ using standard artifact coordinates.
The no-op binding suppresses logging-provider warnings; application errors are
reported explicitly to stderr.

## SHA-256 checksums

```text
dd0ce1b55a3ed2080cb70f9c655850cda86c206862310009dcb5e5c95265a5e0  gson-2.13.2.jar
d3ef575e3e4979678dc01bf1dcce51021493b4d11fb7f1be8ad982877c16a1c0  slf4j-api-1.7.36.jar
c214958b07816cb4412b30c7bdbd4308ffdc6ba2a83767b8f3a9229cbd9274d6  slf4j-nop-1.7.36.jar
a3f53a2aa15ae9425a9e793bbe9c8e5288febeb4b65ef5c1a4e80d4c2045cf08  sqlite-jdbc-3.50.3.0.jar
```
